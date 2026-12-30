#!/usr/bin/env python3
"""
Assina PDFs da FELPMA com o e-CPF A1 (ICP-Brasil) da Lívia Figueiredo Soares.

- Padrão PAdES (ETSI EN 319 142-1), subfiltro ETSI.CAdES.detached
- Carimbo do tempo RFC 3161 (TSA DigiCert)
- Assinatura visível posicionada sobre o bloco de assinatura da Lívia
- Preserva o original: grava um novo PDF ao lado

A senha do .pfx NÃO fica no código. É lida de:
  1) variável de ambiente PFXPASS, ou
  2) digitação oculta no terminal (getpass).

Uso:
    python assinar_pdf.py              # assina de verdade (com carimbo do tempo)
    python assinar_pdf.py --preview    # gera prévia em /tmp, sem carimbo do tempo
"""

from __future__ import annotations

import getpass
import os
import sys
from pathlib import Path

from pyhanko.pdf_utils.font.opentype import GlyphAccumulatorFactory
from pyhanko.pdf_utils.incremental_writer import IncrementalPdfFileWriter
from pyhanko.pdf_utils.layout import AxisAlignment, Margins, SimpleBoxLayoutRule
from pyhanko.pdf_utils.text import TextBoxStyle
from pyhanko.sign import signers
from pyhanko.sign.fields import SigFieldSpec, SigSeedSubFilter
from pyhanko.sign.signers.pdf_signer import PdfSignatureMetadata, PdfSigner
from pyhanko.sign.timestamps import HTTPTimeStamper
from pyhanko.stamp import TextStampStyle

# --------------------------------------------------------------------------
# Configuração
# --------------------------------------------------------------------------

BASE = Path(__file__).resolve().parent
PREVIEW = "--preview" in sys.argv

# pyHanko posiciona os glifos assumindo 1000 unidades/em; a Arial do sistema usa
# 2048. Esta é a Arial convertida para 1000 upem (ver fonts/README.md).
FONT = BASE / "fonts" / "Arial-upem1000.ttf"

CERT_PFX = Path.home() / "Downloads" / "174318641_LIVIA_FIGUEIREDO_SOARES10070827710.pfx"
TSA_URL = "http://timestamp.digicert.com"

SIGNER_NAME = "LIVIA FIGUEIREDO SOARES"
SIGNER_CPF = "100.708.277-10"
SIGNER_ENTITY = "Escola Brasil de Força"
LOCATION = "São Luís - MA"

DOWNLOADS = Path.home() / "Downloads"
OUT_DIR = DOWNLOADS

# O bloco da Lívia é a coluna do meio. Coordenadas lidas do próprio PDF:
# linha de assinatura em y=125.9 (termo) e y=418.0 (edital), x=237.6.
JOBS = [
    {
        "key": "termo",
        "src": DOWNLOADS / "termo-frustracao-assembleia-felpma.docx.pdf",
        "page": 0,
        "box": (237.6, 128.0, 389.6, 162.0),
        "doc": "Termo de Frustração e Certidão de Não Realização de AGO Eleitoral",
        "field": "AssinaturaLiviaTermoFrustracao",
        "out_name": "termo-frustracao-assembleia-felpma-ASSINADO-LIVIA.pdf",
    },
    {
        "key": "edital",
        # v5: data da eleição corrigida para 14/12/2026 (Segunda-feira)
        "src": DOWNLOADS / "edital-convocacao-eleicao-felpma-v5.docx.pdf",
        "page": 1,
        "box": (237.6, 421.0, 389.6, 465.0),
        "doc": "Edital de Convocação nº 02/2026",
        "field": "AssinaturaLiviaEditalConvocacao",
        "out_name": "edital-convocacao-eleicao-felpma-v5-ASSINADO-LIVIA.pdf",
    },
]


def parse_args() -> tuple[bool, str | None]:
    """Suporta --preview e --job <chave>."""
    only = None
    argv = sys.argv[1:]
    for i, arg in enumerate(argv):
        if arg == "--job" and i + 1 < len(argv):
            only = argv[i + 1]
    return "--preview" in argv, only


def build_stamp_style() -> TextStampStyle:
    """Carimbo visível: caixa discreta, fonte embutida, quatro linhas."""
    return TextStampStyle(
        border_width=0.7,
        border_color=(0.11, 0.29, 0.53),  # azul institucional
        stamp_text=(
            "Assinado digitalmente por\n"
            "%(name)s\n"
            "CPF %(cpf)s · e-CPF A1 ICP-Brasil\n"
            "%(ts)s · FELPMA"
        ),
        timestamp_format="%d/%m/%Y %H:%M %Z",
        text_box_style=TextBoxStyle(
            font=GlyphAccumulatorFactory(str(FONT), font_size=6),
            font_size=6,
            leading=7,
            text_color=(0.10, 0.10, 0.12),
            box_layout_rule=SimpleBoxLayoutRule(
                x_align=AxisAlignment.ALIGN_MID,
                y_align=AxisAlignment.ALIGN_MID,
                margins=Margins(left=5, right=5, top=4, bottom=4),
            ),
        ),
    )


def get_passphrase() -> str:
    env = os.environ.get("PFXPASS")
    if env:
        return env
    try:
        return getpass.getpass("Senha do certificado (.pfx) da Lívia: ")
    except (EOFError, KeyboardInterrupt):
        sys.exit("\nCancelado.")


def sign_one(job: dict, signer, timestamper, style: TextStampStyle) -> None:
    src = job["src"]
    out = OUT_DIR / job["out_name"]
    if not src.exists():
        sys.exit(f"Arquivo não encontrado: {src}")

    meta = PdfSignatureMetadata(
        field_name=job["field"],
        md_algorithm="sha256",
        subfilter=SigSeedSubFilter.PADES,
        reason=f"Assinatura do {job['doc']}",
        location=LOCATION,
        signer_key_usage="non_repudiation",
    )
    spec = SigFieldSpec(job["field"], on_page=job["page"], box=job["box"])

    with src.open("rb") as infile:
        writer = IncrementalPdfFileWriter(infile)
        pdf_signer = PdfSigner(
            meta,
            signer,
            timestamper=timestamper,
            stamp_style=style,
            new_field_spec=spec,
        )
        with out.open("wb") as outfile:
            pdf_signer.sign_pdf(
                writer,
                output=outfile,
                appearance_text_params={
                    "name": SIGNER_NAME,
                    "cpf": SIGNER_CPF,
                    "entity": SIGNER_ENTITY,
                },
            )

    print(f"  ✓ {out}")


def main() -> None:
    global PREVIEW, OUT_DIR
    PREVIEW, only = parse_args()
    if PREVIEW:
        OUT_DIR = Path("/tmp/felpma-preview")

    jobs = [j for j in JOBS if only is None or j["key"] == only]
    if not jobs:
        sys.exit(f"Nenhum documento com a chave {only!r}. Opções: "
                 + ", ".join(j["key"] for j in JOBS))

    if not CERT_PFX.exists():
        sys.exit(f"Certificado não encontrado: {CERT_PFX}")
    if not FONT.exists():
        sys.exit(f"Fonte não encontrada: {FONT}")

    passphrase = get_passphrase()
    try:
        signer = signers.SimpleSigner.load_pkcs12(
            pfx_file=str(CERT_PFX),
            passphrase=passphrase.encode("utf-8"),
            prefer_pss=False,
        )
    except Exception as exc:  # senha errada / arquivo corrompido
        sys.exit(f"Não consegui abrir o certificado: {type(exc).__name__}: {exc}")

    if signer is None or signer.signing_cert is None:
        sys.exit("O .pfx não contém certificado de titular.")

    validity = signer.signing_cert["tbs_certificate"]["validity"]
    print(f"Certificado: {signer.signing_cert.subject.human_friendly}")
    print(f"Validade   : {validity['not_before'].native:%d/%m/%Y} → "
          f"{validity['not_after'].native:%d/%m/%Y}")
    print(f"Carimbo do tempo: {'DESATIVADO (prévia)' if PREVIEW else TSA_URL}\n")

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    timestamper = None if PREVIEW else HTTPTimeStamper(TSA_URL, timeout=30)
    style = build_stamp_style()

    for job in jobs:
        print(f"Assinando {job['doc']}...")
        sign_one(job, signer, timestamper, style)

    print("\nConcluído." if not PREVIEW else f"\nPrévia em {OUT_DIR}")


if __name__ == "__main__":
    main()
