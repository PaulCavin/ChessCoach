"""Appli autonome (D-020) : fichiers générés à jour, site complet, exercices de tactique cohérents."""

import json
import re

import chess
import pytest

from chesscoach.app import build
from chesscoach.app.puzzles import QUOTAS, select, theme_of

APP = build.ROOT / "app"
PUZZLES = json.loads((APP / "data" / "puzzles.json").read_text(encoding="utf-8"))


def test_generated_files_are_up_to_date():
    stale = [f.name for f, text in build.outputs().items() if f.read_text(encoding="utf-8") != text]
    assert not stale, "relancer python -m chesscoach.app.build"


def test_site_lists_every_file_for_offline_use(tmp_path):
    out = tmp_path / "site"
    build.site(out)
    worker = (out / "sw.js").read_text(encoding="utf-8")
    listed = set(json.loads(re.search(r"const FILES = (\[.*\]);", worker).group(1)))
    present = {f.relative_to(out).as_posix() for f in out.rglob("*") if f.is_file()}
    assert listed == present - {"sw.js"} | {"./"}
    assert 'VERSION = "dev"' not in worker
    # Adresses relatives partout : le site est publié dans un sous-dossier.
    manifest = json.loads((out / "manifest.webmanifest").read_text(encoding="utf-8"))
    assert all((out / icon["src"]).is_file() for icon in manifest["icons"])
    for ref in re.findall(r'(?:href|src)="([^"#]+)"', (out / "index.html").read_text(encoding="utf-8")):
        assert (out / ref).is_file(), ref


def test_puzzles_are_legal_and_varied():
    assert len({p["id"] for p in PUZZLES}) == len(PUZZLES)
    assert {p["theme"] for p in PUZZLES} == set(QUOTAS)
    for p in PUZZLES:
        board = chess.Board(p["fen"])
        assert board.is_valid()
        move = chess.Move.from_uci(p["best"])
        assert move in board.legal_moves
        assert p["level"] == QUOTAS[p["theme"]][1]
        if p["theme"] == "mate1":
            board.push(move)
            assert board.is_checkmate()


@pytest.mark.parametrize(
    ("fen", "san", "best", "second", "theme"),
    [
        ("6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1", "Ra8", 99_999, 500, "mate1"),
        ("6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1", "Ra8", 99_995, 500, "endgame"),  # mat en 5 : trop long pour un thème
        ("r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1", "Nc7", 500, 0, "fork"),
        ("4k3/8/8/3r4/8/4N3/8/4K3 w - - 0 1", "Nxd5", 500, -300, "free"),
    ],
)
def test_theme(fen, san, best, second, theme):
    board = chess.Board(fen)
    assert theme_of(board, board.parse_san(san), best, second) == theme


def test_selection_respects_quotas_and_removes_duplicates():
    quota = QUOTAS["mate1"][0]
    found = [{"id": f"{i:04}", "theme": "mate1"} for i in range(quota + 5)]
    kept = select(found + found)
    assert len(kept) == quota == len({p["id"] for p in kept})
