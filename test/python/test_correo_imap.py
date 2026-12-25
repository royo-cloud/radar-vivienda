"""python3 -m unittest discover -s test/python"""

import mailbox
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "herramientas"))
import correo_imap  # noqa: E402

MENSAJES = {
    7: ("idealista.com", b"From: noresponder@idealista.com\r\nSubject: uno\r\n\r\nuno\r\n"),
    9: ("example.com", b"From: alguien@example.com\r\nSubject: personal\r\n\r\nno se toca\r\n"),
    12: ("fotocasa.es", b"From: enviosfotocasa@fotocasa.es\r\nSubject: dos\r\n\r\nFrom aqui sigue\r\n"),
}


class Buzon:
    """Responde como imaplib y apunta lo que se le pide."""

    def __init__(self):
        self.ordenes = []

    def select(self, carpeta, readonly=False):
        self.ordenes.append(("SELECT", carpeta, readonly))
        return ("OK", [b"3"]) if carpeta != '"Nada"' else ("NO", [b"no existe"])

    def uid(self, orden, *argumentos):
        self.ordenes.append((orden, *argumentos))
        if orden == "SEARCH":
            remitente = argumentos[2].strip('"')
            return "OK", [b" ".join(str(n).encode() for n, (de, _) in MENSAJES.items() if de == remitente)]
        n = int(argumentos[0])
        return "OK", [(b"1 (UID %d BODY[] {99}" % n, MENSAJES[n][1]), b")"]


class CorreoImap(unittest.TestCase):
    def bajar(self, buzon, destino, **opciones):
        return correo_imap.descargar(buzon, destino, pausa=0, avisar=lambda *_: None, **opciones)

    def test_baja_solo_lo_de_los_portales_y_una_vez(self):
        with tempfile.TemporaryDirectory() as carpeta:
            destino = str(Path(carpeta) / "alertas.mbox")
            buzon = Buzon()
            self.assertEqual(self.bajar(buzon, destino), 2)
            self.assertEqual(self.bajar(buzon, destino), 0)
            caja = mailbox.mbox(destino)
            self.assertEqual([m["Subject"] for m in caja], ["uno", "dos"])
            caja.close()
            self.assertIn(b"\n>From aqui sigue", Path(destino).read_bytes())

    def test_una_carpeta_con_tildes_tampoco_se_repite(self):
        with tempfile.TemporaryDirectory() as carpeta:
            destino = str(Path(carpeta) / "alertas.mbox")
            self.assertEqual([self.bajar(Buzon(), destino, carpeta="Búsquedas") for _ in range(3)], [2, 0, 0])

    def test_sin_resultados(self):
        buzon = Buzon()
        buzon.uid = lambda orden, *_: ("OK", [None])
        with tempfile.TemporaryDirectory() as carpeta:
            self.assertEqual(self.bajar(buzon, str(Path(carpeta) / "a.mbox")), 0)

    def test_no_toca_el_buzon(self):
        with tempfile.TemporaryDirectory() as carpeta:
            buzon = Buzon()
            self.bajar(buzon, str(Path(carpeta) / "a.mbox"), desde="2026-11-03")
        self.assertEqual(buzon.ordenes[0], ("SELECT", '"INBOX"', True))
        self.assertEqual({o[0] for o in buzon.ordenes}, {"SELECT", "SEARCH", "FETCH"})
        self.assertTrue(all(o[2] == "(BODY.PEEK[])" for o in buzon.ordenes if o[0] == "FETCH"))
        self.assertIn(("SEARCH", None, "FROM", '"idealista.com"', "SINCE", "03-Nov-2026"), buzon.ordenes)

    def test_carpetas(self):
        self.assertEqual(correo_imap.nombre_imap("Búsquedas & más"), "B&APo-squedas &- m&AOE-s")
        self.assertEqual(correo_imap.nombre_imap("日本"), "&ZeVnLA-")
        with tempfile.TemporaryDirectory() as carpeta, self.assertRaisesRegex(RuntimeError, "Nada"):
            self.bajar(Buzon(), str(Path(carpeta) / "a.mbox"), carpeta="Nada")


if __name__ == "__main__":
    unittest.main()
