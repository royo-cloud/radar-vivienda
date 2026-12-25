#!/usr/bin/env python3
"""Baja tus alertas inmobiliarias de cualquier correo con IMAP a un archivo .mbox.

Para quien no usa Gmail o prefiere no instalar nada en su cuenta. Solo necesita
Python 3.9 o posterior, sin paquetes. Abre el buzón en modo de solo lectura: no
marca, mueve ni borra nada, y solo descarga los mensajes de los portales.

    python3 herramientas/correo_imap.py --servidor imap.example.com --usuario yo@example.com
    npx github:royo-cloud/radar-vivienda importar alertas.mbox --situar

Pide la contraseña por teclado (o la lee de RADAR_CLAVE) y no la guarda. Muchos
proveedores exigen una «contraseña de aplicación» en lugar de la normal.
"""

import argparse
import base64
import getpass
import imaplib
import mailbox
import os
import re
import sys
import time

REMITENTES = ("idealista.com", "fotocasa.es")
TANDA = 25


def nombre_imap(carpeta):
    """Los nombres con tildes («Búsquedas») viajan en una variante de UTF-7."""

    def codificar(m):
        return "&" + base64.b64encode(m.group().encode("utf-16-be")).decode().rstrip("=").replace("/", ",") + "-"

    return re.sub(r"[^\x20-\x7e]+", codificar, carpeta.replace("&", "&-"))


def identificadores(imap, desde=None):
    """Números de los mensajes de los portales, sin repetir y del más antiguo al más reciente."""
    vistos = set()
    for remitente in REMITENTES:
        criterio = ["FROM", f'"{remitente}"']
        if desde:
            criterio += ["SINCE", time.strftime("%d-%b-%Y", time.strptime(desde, "%Y-%m-%d"))]
        estado, datos = imap.uid("SEARCH", None, *criterio)
        if estado != "OK":
            raise RuntimeError(f"el servidor no ha podido buscar: {datos}")
        vistos.update(int(n) for n in (datos[0] or b"").split())  # sin resultados, algunos servidores no devuelven nada
    return sorted(vistos)


def ya_descargados(caja):
    return {m["X-Radar-UID"] for m in caja if m["X-Radar-UID"]}


def descargar(imap, destino, carpeta="INBOX", desde=None, pausa=0.5, avisar=print):
    """Añade a `destino` los mensajes que falten. Devuelve cuántos ha bajado."""
    # En ASCII: una cabecera con tildes se guarda codificada y no se reconocería la próxima vez
    interno = nombre_imap(carpeta)
    estado, datos = imap.select(f'"{interno}"', readonly=True)
    if estado != "OK":
        raise RuntimeError(f"no se puede abrir la carpeta «{carpeta}»: {datos}")
    caja = mailbox.mbox(destino)
    try:
        hechos = ya_descargados(caja)
        pendientes = [n for n in identificadores(imap, desde) if f"{interno}/{n}" not in hechos]
        nuevos = 0
        for i in range(0, len(pendientes), TANDA):
            for n in pendientes[i : i + TANDA]:
                # BODY.PEEK no marca el mensaje como leído
                estado, partes = imap.uid("FETCH", str(n), "(BODY.PEEK[])")
                cuerpo = next((p[1] for p in partes or [] if isinstance(p, tuple)), None)
                if estado != "OK" or not cuerpo:
                    continue
                mensaje = mailbox.mboxMessage(cuerpo)
                mensaje["X-Radar-UID"] = f"{interno}/{n}"
                caja.add(mensaje)
                nuevos += 1
            caja.flush()
            avisar(f"{min(i + TANDA, len(pendientes))} de {len(pendientes)}")
            time.sleep(pausa)
        return nuevos
    finally:
        caja.close()


def main(argumentos=None):
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument("--servidor", required=True, help="por ejemplo, imap.example.com")
    p.add_argument("--puerto", type=int, default=993)
    p.add_argument("--usuario", required=True)
    p.add_argument("--carpeta", default="INBOX", help="por defecto, la bandeja de entrada")
    p.add_argument("--desde", help="fecha AAAA-MM-DD; sin ella, todo el histórico")
    p.add_argument("--destino", default="alertas.mbox")
    a = p.parse_args(argumentos)
    if a.desde and not re.fullmatch(r"\d{4}-\d\d-\d\d", a.desde):
        p.error("--desde va como AAAA-MM-DD")
    clave = os.environ.get("RADAR_CLAVE") or getpass.getpass(f"Contraseña de {a.usuario}: ")
    imap = imaplib.IMAP4_SSL(a.servidor, a.puerto)
    try:
        imap.login(a.usuario, clave)
        n = descargar(imap, a.destino, a.carpeta, a.desde)
    except (imaplib.IMAP4.error, RuntimeError) as error:
        print(f"Error: {error}", file=sys.stderr)
        return 1
    finally:
        try:
            imap.logout()
        except (imaplib.IMAP4.error, OSError):
            pass
    print(f"{n} correos nuevos en {a.destino}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
