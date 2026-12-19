"""R25.1 content-height layout was superseded in R25.2. Run current layout tests."""
from pathlib import Path
import runpy
runpy.run_path(str(Path(__file__).with_name('balanced-workspace-r25-2.py')),run_name='__main__')
