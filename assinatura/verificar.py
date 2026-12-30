#!/usr/bin/env python3
"""
Verifica assinaturas PAdES em PDFs, ancorando na AC Raiz do ICP-Brasil.

Não precisa de senha nem do certificado: as âncoras de confiança usadas são
apenas os certificados públicos em assinatura/ (*.pem).

Uso:
    python verificar.py                       # verifica os dois PDFs assinados
    python verificar.py arquivo1.pdf arquivo2.pdf
    python verificar.py pasta/                # todos os .pdf da pasta

Saída: código 0 se todas as assinaturas estiverem íntegras e confiáveis.
"""

from __future__ import annotations

import sys
from pathlib import Path

from pyhanko.keys import load_certs_from_pemder
from pyhanko.pdf_utils.reader import PdfFileReader
from pyhanko.sign.validation import validate_pdf_signature
from pyhanko_certvalidator import ValidationContext

BASE = Path(__file__).resolve().parent
DOWNLOADS = Path.home() / "Downloads"

TRUST_ANCHORS = [
    BASE / "icp-brasil-acraiz-v5.pem",
    BASE / "digicert-assured-id-root.pem",
]

DEFAULT_TARGETS = [
    DOWNLOADS / "termo-frustracao-assembleia-felpma-ASSINADO-LIVIA.pdf",
    DOWNLOADS / "edital-convocacao-eleicao-felpma-v5-ASSINADO-LIVIA.pdf",
]


def collect_targets(argv: list[str]) -> list[Path]:
    if not argv:
        return [p for p in DEFAULT_TARGETS if p.exists()]

    out: list[Path] = []
    for arg in argv:
        p = Path(arg).expanduser()
        if p.is_dir():
            out.extend(sorted(p.glob("*.pdf")))
        elif p.is_file():
            out.append(p)
        else:
            print(f"! não encontrado: {p}")
    return out


def verify(path: Path, vc: ValidationContext) -> bool:
    print("=" * 74)
    print(path.name)

    try:
        reader = PdfFileReader(path.open("rb"))
        signatures = reader.embedded_signatures
    except Exception as exc:
        print(f"  ! não consegui abrir: {type(exc).__name__}: {exc}")
        return False

    if not signatures:
        print("  ! nenhuma assinatura encontrada")
        return False

    ok = True
    for sig in signatures:
        try:
            status = validate_pdf_signature(sig, vc)
        except Exception as exc:
            print(f"  ! erro ao validar: {type(exc).__name__}: {exc}")
            ok = False
            continue

        subfilter = sig.sig_object.get("/SubFilter")
        print(f"  campo............: {sig.field_name}")
        print(f"  subfiltro........: {subfilter}"
              f"{'  (PAdES)' if str(subfilter).endswith('CAdES.detached') else ''}")
        print(f"  assinante........: {status.signing_cert.subject.human_friendly}")
        print(f"  documento íntegro: {status.intact}")
        print(f"  criptografia ok..: {status.valid}")
        print(f"  cadeia confiável.: {status.trusted}")
        print(f"  cobertura........: {status.coverage.name}")
        print(f"  assinado em......: {status.signer_reported_dt:%d/%m/%Y %H:%M:%S %Z}")

        ts = status.timestamp_validity
        if ts:
            print(f"  carimbo do tempo.: {ts.timestamp:%d/%m/%Y %H:%M:%S %Z} "
                  f"(íntegro={ts.intact}, confiável={ts.trusted})")
        else:
            print("  carimbo do tempo.: ausente")

        print(f"  resumo...........: {status.summary()}")
        print(f"  veredito.........: {'OK' if status.bottom_line else 'ATENÇÃO'}")

        ok = ok and bool(status.bottom_line)

    return ok


def main() -> None:
    missing = [p for p in TRUST_ANCHORS if not p.exists()]
    if missing:
        sys.exit("Âncoras de confiança ausentes: " + ", ".join(str(p) for p in missing))

    trust_roots = []
    for p in TRUST_ANCHORS:
        trust_roots.extend(load_certs_from_pemder([str(p)]))

    vc = ValidationContext(
        trust_roots=trust_roots,
        allow_fetching=False,     # validação offline
        revocation_mode="soft-fail",
    )

    targets = collect_targets(sys.argv[1:])
    if not targets:
        sys.exit("Nenhum PDF para verificar.")

    results = [verify(p, vc) for p in targets]

    print("=" * 74)
    print(f"{sum(results)}/{len(results)} arquivo(s) com assinatura válida e confiável.")
    sys.exit(0 if all(results) else 1)


if __name__ == "__main__":
    main()
