set -eu
cd "$(dirname "$0")/../.."
f_work='outputs/Полив-2-га/02-Смета-и-испытания.xlsx'
skill_work=${SPREADSHEET_CONTAINER_TOOLS:?Set SPREADSHEET_CONTAINER_TOOLS to the directory containing set_default_font.py and check_style.py}
py_run=${KAPLYA_PYTHON:-python3}
"${KAPLYA_NODE:-node}" work/kaplya-2ha-plan/book.mjs
mv "$f_work.inspect.ndjson" work/kaplya-2ha-plan/export-inspect.ndjson
"$py_run" work/kaplya-2ha-plan/xlinks.py
"$py_run" "$skill_work/set_default_font.py" "$f_work" --middle --print-output 'Смета' --print-output 'Расход' --print-output 'Испытание зоны'
"$py_run" "$skill_work/check_style.py" "$f_work" --middle --gutter 'Смета!A' --gutter 'Расход!A' --gutter 'Испытание зоны!A' --title 'Смета!B2:O2' --title 'Расход!B2:D2' --title 'Испытание зоны!B2:E2' --print-output 'Смета' --print-output 'Расход' --print-output 'Испытание зоны' > work/kaplya-2ha-plan/style.json
"$py_run" "$skill_work/check_formulas.py" "$f_work" --business-rule 'Смета!I15:L72' 'Если у поставщика нет цены, статья остаётся без суммы; согласованная нулевая цена даёт ноль.' --business-rule 'Испытание зоны!D9:D24' 'Форма полевых измерений разделяет незаполненную ячейку и замер с нулевой подачей.' --business-rule 'Испытание зоны!C26:C27' 'Одновременный сбор с 16 точек для нижней четверти.'
