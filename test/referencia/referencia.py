#!/usr/bin/env python3
"""Segunda implementación, independiente, de los cálculos del Radar.

No comparte ni una línea con el código en JavaScript: usa NumPy y, donde se puede,
la definición directa en lugar de la fórmula abreviada (por ejemplo, el error
«dejando uno fuera» se comprueba quitando de verdad la observación).

    python3 test/referencia/referencia.py entrada.json > salida.json

Lo ejecuta test/unidad/referencia.test.js; si no hay NumPy, esa prueba se salta.
"""
import json
import sys

import numpy as np

HUBER = 1.345


def ajustar(X, y, lam=1.0, vueltas=25):
    """Ridge con pesos de Huber por mínimos cuadrados reponderados."""
    n, k = X.shape
    P = lam * np.eye(k)
    P[0, 0] = 0
    w = np.ones(n)
    for _ in range(vueltas):
        W = np.diag(w)
        b = np.linalg.solve(X.T @ W @ X + P, X.T @ W @ y)
        e = y - X @ b
        s = max(1e-6, np.median(np.abs(e)) / 0.6745)
        nuevos = np.minimum(1, HUBER * s / np.maximum(1e-12, np.abs(e)))
        w_usado, w = w, nuevos
    return b, e, w, w_usado


def regresion(X, y):
    b, e, w, usado = ajustar(X, y)
    n, k = X.shape
    P = np.eye(k)
    P[0, 0] = 0
    inv = np.linalg.inv(X.T @ np.diag(usado) @ X + P)
    h = np.einsum("ij,jk,ik->i", X, inv, X)
    varianza = (w * e**2).sum() / w.sum() * n / max(1, n - k)
    # Comprobación por fuerza bruta: sin la observación i, con los mismos pesos, el residuo es e / (1 - h w)
    brutos = []
    for i in range(0, n, max(1, n // 12)):
        q = np.arange(n) != i
        bi = np.linalg.solve(X[q].T @ np.diag(w[q]) @ X[q] + P, X[q].T @ np.diag(w[q]) @ y[q])
        brutos.append([i, float(y[i] - X[i] @ bi)])
    return {
        "coef": b.tolist(),
        "loo": (e / np.maximum(0.05, 1 - h * w)).tolist(),
        "t": (b / np.sqrt(np.diag(inv) * varianza)).tolist(),
        "brutos": brutos,
    }


def poisson(d):
    """Poisson con valores esperados: máximo de la verosimilitud penalizada, bajando por el gradiente con hessiana numérica."""
    X, e, y = (np.array(d[k], float) for k in ("x", "expuesto", "sucesos"))
    m, w = np.array(d["esperado"], float), np.array(d["peso"], float)

    def coste(b):
        eta = X @ b
        return float((e * np.exp(eta) - y * eta).sum() + 0.5 * (w * (b - m) ** 2).sum())

    b = m.copy()
    for _ in range(200):
        g = X.T @ (e * np.exp(X @ b) - y) + w * (b - m)
        H = (X * (e * np.exp(X @ b))[:, None]).T @ X + np.diag(w)
        paso, t = np.linalg.solve(H, g), 1.0
        while coste(b - t * paso) > coste(b) and t > 1e-12:
            t /= 2
        b = b - t * paso
        if np.abs(paso).max() < 1e-13:
            break
    return {"coef": b.tolist(), "error": np.sqrt(np.diag(np.linalg.pinv(H))).tolist()}


def kaplan_meier(dias, ocurre):
    dias, ocurre = np.array(dias), np.array(ocurre, bool)
    s, curva = 1.0, [[0, 0.0]]
    for t in np.unique(dias[ocurre]):
        s *= 1 - ((dias == t) & ocurre).sum() / (dias >= t).sum()
        curva.append([int(t), float(1 - s)])
    return curva


def calidad(valor, precio):
    r = valor / precio
    med = np.median(r)
    x = np.log(0.5 * precio + 0.5 * valor / med) / np.log(2)
    y = (r - med) / med
    A = np.column_stack([np.ones_like(x), x])
    (b0, b1), *_ = np.linalg.lstsq(A, y, rcond=None)
    s2 = ((y - b0 - b1 * x) ** 2).sum() / (len(x) - 2)
    ee = np.sqrt(s2 * np.linalg.inv(A.T @ A)[1, 1])
    ape = np.abs(r - 1)
    return {
        "vei": vei(r, 0.5 * precio + 0.5 * valor / med),
        "mdape": float(np.median(ape)),
        "mape": float(ape.mean()),
        "ppe10": float((ape <= 0.10).mean()),
        "ppe20": float((ape <= 0.20).mean()),
        "ratioMediana": float(med),
        "cod": float(np.abs(r - med).mean() / med),
        "prd": float(r.mean() / (valor.sum() / precio.sum())),
        "prb": [float(b1), float(b1 - 1.645 * ee), float(b1 + 1.645 * ee)],
    }


def vei(r, mercado):
    """Vertical Equity Indicator (IAAO, 2026, apéndice E), con los grupos cortados por el percentil R-7."""
    n = len(r)
    k = 10 if n > 500 else 4 if n > 50 else 2
    r = r[np.argsort(mercado, kind="stable")]
    fin = [int(np.floor(i * (n - 1) / k + 1)) for i in range(1, k + 1)]
    grupos = [r[a:b] for a, b in zip([0] + fin[:-1], fin)]
    m = [np.median(g) for g in (grupos[0], grupos[-1])]
    ee = [q * np.sqrt(np.pi / 2) * np.log(g).std(ddof=1) / np.sqrt(len(g)) for q, g in zip(m, (grupos[0], grupos[-1]))]
    margen = 1.645 * np.sqrt(ee[0] ** 2 + ee[1] ** 2)
    return [float((m[1] - m[0] + d) / np.median(r)) for d in (0, -margen, margen)]


def main():
    d = json.load(open(sys.argv[1], encoding="utf-8"))
    json.dump(
        {
            "regresion": regresion(np.array(d["X"], float), np.array(d["y"], float)),
            "poisson": poisson(d["poisson"]),
            "kaplanMeier": kaplan_meier(*d["km"]),
            "calidad": calidad(np.array(d["valor"], float), np.array(d["precio"], float)),
            "cuantiles": [float(np.quantile(d["precio"], q)) for q in (0.1, 0.25, 0.5, 0.9)],
        },
        sys.stdout,
    )


if __name__ == "__main__":
    main()
