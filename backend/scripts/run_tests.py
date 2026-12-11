"""
Run every backend test module (app/**/test_*.py) in one process.

Run from backend/:
    python -m scripts.run_tests        # add -v for test names

(unittest discover can't be used: app/ has no __init__.py.)
"""

import os
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

os.environ.setdefault("JWT_SECRET_KEY", "test-secret")
sys.path.insert(0, str(ROOT))

modules = sorted(
    ".".join(path.relative_to(ROOT).with_suffix("").parts)
    for path in (ROOT / "app").rglob("test_*.py")
)

if __name__ == "__main__":
    # reversed: run in reverse order, to check tests don't depend on import order.
    if "--reverse" in sys.argv:
        sys.argv.remove("--reverse")
        modules.reverse()
    unittest.main(module=None, argv=[sys.argv[0], *sys.argv[1:], *modules])
