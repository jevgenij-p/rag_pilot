---
name: rag-add-format
description: Добавление или доработка парсера формата документа в RAG Pilot (новое расширение, улучшение извлечения таблиц/OCR, точные локаторы ссылок). Использовать при задачах «поддержать формат X», «плохо разбираются таблицы», «ссылка указывает не на ту страницу».
---

# Добавление формата документа

## Контракт парсера
Парсер возвращает `ParsedDocument { blocks: Block[]; pageCount? }` (`apps/api/src/types.ts`):
- `heading` (text, level ≥ 0) — задаёт раздел; чанкер режет по заголовкам и пишет путь раздела в `locator.section`;
- `text` — абзац с `loc`;
- `table` — `header` + `rows[]`, каждая строка со своим `loc` (шапка повторяется в каждом чанке).
**Каждый блок обязан иметь локатор** — без него ответ не сможет сослаться на часть документа. Поля: `page`, `slide`, `sheet`+`rowStart/rowEnd`+`cellRange`, `paragraph`, `line`. Диапазоны объединяет `mergeLocators`.

## Шаги
1. Лицензия библиотеки: только MIT / Apache 2.0 / BSD / PostgreSQL. Не брать AGPL/GPL (PyMuPDF, Marker и т. п.).
2. Решить, кто парсит:
   - Docling уже умеет формат (PDF, DOCX, PPTX, HTML, изображения, AsciiDoc и др.) → только добавить расширение в `parsing/detect.ts` (`BY_EXT`, при двоичном формате — `EXPECTED_MIME`) и ветку в `parsing/index.ts`, ведущую в `parseWithDocling`.
   - Нужна точность, которой нет в Docling (например, лист/ячейки Excel) → свой парсер в `parsing/<format>.ts` на Node-библиотеке.
   - Старые `.doc/.xls/.ppt` → конвертация LibreOffice (`soffice --headless --convert-to docx`) в отдельном контейнере, затем существующий парсер.
3. Добавить расширение в `ACCEPT` в `apps/web/src/components/DocumentsView.tsx` и в подпись дропзоны.
4. Тест в `apps/api/test/`: фикстура → ожидаемые блоки и локаторы (по образцу `parsing.test.ts`). Для Docling — маленький JSON `DoclingDocument` в тесте, без живого сервиса.
5. `pnpm typecheck && pnpm test`, затем сквозная проверка: загрузить реальный файл, `GET /api/documents/:id/chunks` — проверить текст и `locator`, задать вопрос и открыть ссылку.
6. Обновить таблицу форматов в `README.md`.

## Подводные камни
- DOCX не имеет страниц: локатор — номера абзацев и раздел.
- Для PPTX Docling отдаёт `page_no` = номер слайда — парсер пишет его в `slide`.
- Сканы: OCR включён (`do_ocr`), языки — `OCR_LANGS`. Пустой результат = ошибка «текст не найден», а не пустой документ.
