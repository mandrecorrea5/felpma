#!/usr/bin/env python3
"""
Corrige a data da eleição no Edital de Convocação nº 02/2026 da FELPMA,
editando o PDF diretamente (o .docx de origem está desatualizado em relação
ao PDF revisado e não serve como fonte).

Alteração:
    "• DATA DA ASSEMBLEIA: 16 de Dezembro de 2026 (Quarta-feira)"
    "• DATA DA ASSEMBLEIA: 14 de Dezembro de 2026 (Segunda-feira)"

O PDF foi exportado do Word com posicionamento glifo a glifo (fonte Cambria
em subconjunto, codificação Identity-H de 2 bytes). Por isso o ajuste é feito
no nível dos glifos:

  1. "16" -> "14": troca do CID do segundo dígito. Dígitos têm a mesma
     largura, então nada mais se desloca.
  2. "(Quarta-" -> "(Segunda-": o bloco é reconstruído com os CIDs corretos e
     os deslocamentos recalculados a partir da tabela /W da fonte.
  3. Os dois blocos seguintes na mesma linha (o "-feira)" e o espaço de
     largura zero) são deslocados pela diferença de largura entre "Quarta" e
     "Segunda".

Uso:
    python ajustar_data_edital.py
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

from pypdf import PdfReader, PdfWriter
from pypdf.generic import DecodedStreamObject, NameObject

BASE = Path(__file__).resolve().parent
SRC = Path.home() / "Downloads" / "edital-convocacao-eleicao-felpma-v4.docx.pdf"
OUT = Path.home() / "Downloads" / "edital-convocacao-eleicao-felpma-v5.docx.pdf"

FONT_SIZE = 14.666667  # /F4 nesse PDF; com o cm 0.75 resulta em 11 pt na página


# --------------------------------------------------------------------------
# CMap / métricas
# --------------------------------------------------------------------------

def parse_cmap(raw: bytes) -> dict[int, str]:
    """code -> unicode a partir de um CMap ToUnicode (bfchar + bfrange)."""
    mapping: dict[int, str] = {}
    for sect in re.finditer(rb"beginbfchar(.*?)endbfchar", raw, re.S):
        for src, dst in re.findall(rb"<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>", sect.group(1)):
            mapping[int(src, 16)] = bytes.fromhex(dst.decode()).decode("utf-16-be", "replace")
    for sect in re.finditer(rb"beginbfrange(.*?)endbfrange", raw, re.S):
        body = sect.group(1)
        for lo, hi, dst in re.findall(
            rb"<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>", body
        ):
            first, last = int(lo, 16), int(hi, 16)
            base = bytes.fromhex(dst.decode()).decode("utf-16-be", "replace")
            for offset in range(last - first + 1):
                mapping[first + offset] = (
                    chr(ord(base) + offset)
                    if len(base) == 1
                    else base[:-1] + chr(ord(base[-1]) + offset)
                )
    return mapping


def parse_widths(w_array) -> dict[int, float]:
    """CID -> largura (1/1000 em) a partir do array /W do CIDFont."""
    widths: dict[int, float] = {}
    i = 0
    while i < len(w_array):
        first = int(w_array[i])
        nxt = w_array[i + 1]
        if isinstance(nxt, (list, tuple)) or hasattr(nxt, "__iter__") and not isinstance(nxt, (int, float)):
            for k, w in enumerate(nxt):
                widths[first + k] = float(w)
            i += 2
        else:
            last = int(nxt)
            w = float(w_array[i + 2])
            for cid in range(first, last + 1):
                widths[cid] = w
            i += 3
    return widths


def adv(width_units: float) -> float:
    """Largura em unidades -> deslocamento em pontos de texto."""
    return width_units * FONT_SIZE / 1000.0


def fmt(x: float) -> str:
    """Formata número no estilo do stream original (sem zeros à direita)."""
    s = f"{x:.7f}".rstrip("0").rstrip(".")
    return s if s not in ("-0", "") else "0"


# --------------------------------------------------------------------------
# Patch
# --------------------------------------------------------------------------

def main() -> None:
    if not SRC.exists():
        sys.exit(f"PDF de origem não encontrado: {SRC}")

    reader = PdfReader(SRC)
    page = reader.pages[0]
    data = page.get_contents().get_data()

    font = page["/Resources"]["/Font"]["/F4"]
    tu = parse_cmap(font["/ToUnicode"].get_data())
    rev = {ch: cid for cid, ch in tu.items()}
    widths = parse_widths(font["/DescendantFonts"][0].get_object()["/W"])

    def cid(ch: str) -> int:
        if ch not in rev:
            sys.exit(f"Glifo {ch!r} ausente do subconjunto da fonte.")
        return rev[ch]

    def hexcid(ch: str) -> str:
        return f"<{cid(ch):04X}>"

    # ---- 1. "16" -> "14" (bloco 48556) ----------------------------------
    # O dígito é o último glifo do bloco: basta trocar o CID.
    old16 = b"164.350357 -13.0696621 Td <00BC> Tj\n8.1153259 0 Td <00C1> Tj"
    new16 = old16.replace(b"<00C1>", f"<{cid('4'):04X}>".encode())
    if data.count(old16) != 1:
        sys.exit("Bloco do dia '16' não localizado de forma única.")
    data = data.replace(old16, new16)

    # ---- 2. "(Quarta-" -> "(Segunda-" (bloco 49702) ---------------------
    start_x = 324.23785
    first_adv = 5.596283  # largura medida do "(" no stream original

    seq = "Segunda-"  # o "(" é mantido como está
    parts = [
        b"BT",
        b"/F4 " + fmt(FONT_SIZE).encode() + b" Tf",
        b"1 0 0 -1 0 .86653614 Tm",
        fmt(start_x).encode() + b" -13.0696621 Td " + hexcid("(").encode() + b" Tj",
    ]

    cursor = start_x
    prev_adv = first_adv
    for ch in seq:
        cursor += prev_adv
        parts.append(
            fmt(prev_adv).encode() + b" 0 Td " + hexcid(ch).encode() + b" Tj"
        )
        prev_adv = adv(widths[cid(ch)])

    new_block = b"\n".join(parts) + b"\nET"

    old_block_start = data.find(b"BT\n/F4 14.666667 Tf\n1 0 0 -1 0 .86653614 Tm\n324.23785")
    if old_block_start < 0:
        sys.exit("Bloco '(Quarta-' não localizado.")
    old_block_end = data.find(b"ET", old_block_start) + 2

    # deslocamento total aplicado ao restante da linha
    old_cursor = 372.8367881          # cursor após o "-" no bloco original
    delta = cursor - old_cursor

    data = data[:old_block_start] + new_block + data[old_block_end:]

    # ---- 3. deslocar os blocos seguintes da mesma linha ------------------
    for old_x in (b"377.70313", b"411.74567"):
        needle = old_x + b" -13.0696621 Td"
        if data.count(needle) != 1:
            sys.exit(f"Referência {old_x.decode()} não localizada de forma única.")
        new_x = fmt(float(old_x) + delta).encode()
        data = data.replace(needle, new_x + b" -13.0696621 Td")

    # ---- 4. gravar PDF novo ---------------------------------------------
    writer = PdfWriter()
    writer.clone_document_from_reader(reader)

    stream = DecodedStreamObject()
    stream.set_data(data)
    writer.pages[0][NameObject("/Contents")] = writer._add_object(stream)

    with OUT.open("wb") as fh:
        writer.write(fh)

    print(f"Deslocamento aplicado: {delta:+.4f} pt")
    print(f"Gravado: {OUT}")


if __name__ == "__main__":
    main()
