//! Dialogs – the Rust counterpart of `HFDialog.tsx`, `WatermarkDialog.tsx`,
//! `FileDialogs.tsx`, `PreferencesDialog.tsx`, `MergeView.tsx`, `UrlDialog.tsx`
//! and the print dialog.

use pdfcore::fonts::FontId;
use pdfcore::spec::{DateFormat, NumStyle, Subset};
use pdfcore::stamp::{font_label, FONT_SIZES, NUMBER_FORMATS};

use crate::app::{App, Dialog};
use crate::html::{checkbox, esc, icon, number_input, select, text_input, trim_num};

const INPUT: &str = "h-8 rounded-md border border-[#c9c9c9] px-2 text-[12.5px] outline-none focus:border-[#1473e6]";

fn shell(title: &str, width: &str, body: String, footer: String) -> String {
    format!(
        "<div class=\"fixed inset-0 z-[100] flex items-center justify-center bg-black/30 p-4\" data-cmd=\"dlg:noop\">\
         <div style=\"width:{width}\" class=\"flex max-h-[88vh] w-full max-w-[94vw] flex-col overflow-hidden rounded-xl border border-[#cfcfcf] bg-white shadow-2xl\">\
         <div class=\"flex items-center justify-between border-b border-[#e2e2e2] px-4 py-2.5\"><b class=\"text-[14px] text-[#111]\">{}</b>\
         <button data-cmd=\"dlg:close\" class=\"rounded p-1 text-[#555] hover:bg-[#eee]\" title=\"Zamknij\">{}</button></div>\
         <div class=\"pc-scroll flex-1 overflow-y-auto px-4 py-3 text-[12.5px] text-[#333]\">{body}</div>\
         <div class=\"flex items-center justify-end gap-2 border-t border-[#e2e2e2] bg-[#fafafa] px-4 py-2.5\">{footer}</div>\
         </div></div>",
        esc(title),
        icon("X", 16)
    )
}

fn ok_button(cmd: &str, label: &str) -> String {
    format!(
        "<button data-cmd=\"{cmd}\" class=\"h-8 rounded-md bg-[#1473e6] px-4 text-[12.5px] font-semibold text-white hover:bg-[#0f62c8]\">{}</button>",
        esc(label)
    )
}

fn cancel_button() -> String {
    "<button data-cmd=\"dlg:close\" class=\"h-8 rounded-md border border-[#c9c9c9] bg-white px-4 text-[12.5px] text-[#333] hover:bg-[#f2f2f2]\">Anuluj</button>".to_string()
}

fn row(label: &str, control: String) -> String {
    format!(
        "<label class=\"mb-2 flex items-center gap-3\"><span class=\"w-[150px] shrink-0 text-[12px] text-[#555]\">{}</span>{}</label>",
        esc(label),
        control
    )
}

fn section(title: &str) -> String {
    format!("<div class=\"mt-3 mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#999]\">{}</div>", esc(title))
}

pub fn render(app: &mut App, dialog: &Dialog) -> String {
    match dialog {
        Dialog::HeaderFooter => header_footer(app),
        Dialog::Watermark => watermark(app),
        Dialog::NewPdf => new_pdf(app),
        Dialog::SaveAs => save_as(app),
        Dialog::Properties => properties(app),
        Dialog::Preferences => preferences(app),
        Dialog::Help => help(),
        Dialog::Shortcuts => shortcuts(),
        Dialog::Print => print(app),
        Dialog::Numbering => numbering(app),
        Dialog::Merge => merge(app),
        Dialog::Url => url(app),
        Dialog::About => about(),
        Dialog::InsertPages => insert_pages(app),
        Dialog::OpenPassword => open_password(app),
    }
}

fn header_footer(app: &mut App) -> String {
    let Some(doc) = app.active_doc() else {
        return shell("Nagłówek i stopka", "[620px]", "Brak dokumentu.".into(), cancel_button());
    };
    let hf = doc.hf.clone();
    let mut body = String::new();
    body.push_str(&checkbox("hf:enabled", hf.enabled, "Włącz nagłówek i stopkę", "mb-3 flex items-center gap-2 text-[12.5px] font-semibold"));
    body.push_str(&section("Nagłówek"));
    for (key, label, value) in [
        ("hf:header:l", "Lewy", &hf.header.l),
        ("hf:header:c", "Środkowy", &hf.header.c),
        ("hf:header:r", "Prawy", &hf.header.r),
    ] {
        body.push_str(&row(label, format!("<div class=\"flex-1\">{}</div>", text_input(key, value, &format!("{INPUT} w-full")))));
    }
    body.push_str(&section("Stopka"));
    for (key, label, value) in [
        ("hf:footer:l", "Lewy", &hf.footer.l),
        ("hf:footer:c", "Środkowy", &hf.footer.c),
        ("hf:footer:r", "Prawy", &hf.footer.r),
    ] {
        body.push_str(&row(label, format!("<div class=\"flex-1\">{}</div>", text_input(key, value, &format!("{INPUT} w-full")))));
    }
    body.push_str("<div class=\"mb-3 rounded-md bg-[#f4f8fe] px-3 py-2 text-[11.5px] leading-relaxed text-[#41556b]\">Znaczniki: <b>&lt;&lt;1&gt;&gt;</b> – numer strony, <b>&lt;&lt;N&gt;&gt;</b> – liczba stron, <b>&lt;&lt;data&gt;&gt;</b> – dzisiejsza data, <b>&lt;&lt;plik&gt;&gt;</b> – nazwa pliku, <b>&lt;&lt;bates&gt;&gt;</b> – numeracja Batesa (np. &lt;&lt;bates:8&gt;&gt;).</div>");
    body.push_str(&section("Format numeru"));
    body.push_str("<div class=\"mb-3 flex flex-wrap gap-1.5\">");
    for (_, label, tpl) in NUMBER_FORMATS {
        body.push_str(&format!(
            "<button data-cmd=\"hf:tpl:{}\" class=\"rounded-md border border-[#d6d6d6] bg-white px-2 py-1 text-[11.5px] hover:border-[#1473e6] hover:bg-[#f4f8fe]\">{}</button>",
            esc(tpl),
            esc(label)
        ));
    }
    body.push_str("</div>");
    body.push_str(&section("Wygląd"));
    body.push_str(&row(
        "Czcionka",
        select(
            "hf:font",
            hf.font.id(),
            &[
                (FontId::Arial.id(), "Arial"),
                (FontId::Times.id(), "Times New Roman"),
                (FontId::Courier.id(), "Courier New"),
                (FontId::Noto.id(), "Noto Sans"),
            ],
            INPUT,
        ),
    ));
    let sizes: Vec<(String, String)> = FONT_SIZES.iter().map(|s| (trim_num(*s), trim_num(*s))).collect();
    let size_opts: Vec<(&str, &str)> = sizes.iter().map(|(a, b)| (a.as_str(), b.as_str())).collect();
    body.push_str(&row("Rozmiar (pt)", select("hf:size", &trim_num(hf.size), &size_opts, INPUT)));
    body.push_str(&row(
        "Kolor",
        format!(
            "<input type=\"color\" data-bind=\"hf:color\" value=\"{}\" class=\"h-8 w-14 cursor-pointer rounded-md border border-[#c9c9c9] bg-white\" />",
            esc(&hf.color)
        ),
    ));
    body.push_str(&row(
        "Przezroczystość %",
        number_input("hf:opacity", hf.opacity * 100.0, 10.0, 100.0, 5.0, &format!("{INPUT} w-24")),
    ));
    body.push_str(&format!(
        "<div class=\"mb-3 flex gap-4\">{}{}</div>",
        checkbox("hf:bold", hf.bold, "Pogrubienie", "flex items-center gap-2"),
        checkbox("hf:underline", hf.underline, "Podkreślenie", "flex items-center gap-2")
    ));
    body.push_str(&section("Marginesy (cale)"));
    body.push_str(&format!(
        "<div class=\"mb-3 grid grid-cols-4 gap-2\">{}{}{}{}</div>",
        row("Góra", number_input("hf:mt", hf.margin_top, 0.0, 3.0, 0.05, &format!("{INPUT} w-full"))),
        row("Dół", number_input("hf:mb", hf.margin_bottom, 0.0, 3.0, 0.05, &format!("{INPUT} w-full"))),
        row("Lewy", number_input("hf:ml", hf.margin_left, 0.0, 3.0, 0.05, &format!("{INPUT} w-full"))),
        row("Prawy", number_input("hf:mr", hf.margin_right, 0.0, 3.0, 0.05, &format!("{INPUT} w-full")))
    ));
    body.push_str(&section("Numeracja"));
    body.push_str(&format!(
        "<div class=\"mb-3 grid grid-cols-3 gap-2\">{}{}{}</div>",
        row(
            "Styl numeru",
            select(
                "hf:numstyle",
                hf.num_style.id(),
                &[
                    (NumStyle::Arabic.id(), "1, 2, 3"),
                    (NumStyle::Roman.id(), "i, ii, iii"),
                    (NumStyle::RomanUpper.id(), "I, II, III"),
                    (NumStyle::Alpha.id(), "a, b, c"),
                    (NumStyle::AlphaUpper.id(), "A, B, C"),
                ],
                INPUT
            )
        ),
        row("Start", number_input("hf:start", hf.start as f64, 0.0, 999999.0, 1.0, &format!("{INPUT} w-full"))),
        row(
            "Format daty",
            select(
                "hf:dateformat",
                hf.date_format.id(),
                &[(DateFormat::Dmy.id(), "31.12.2025"), (DateFormat::Iso.id(), "2025-12-31"), (DateFormat::Long.id(), "31 grudnia 2025")],
                INPUT
            )
        )
    ));
    body.push_str(&format!(
        "<div class=\"mb-3 grid grid-cols-3 gap-2\">{}{}{}</div>",
        row("Strony od", number_input("hf:from", hf.range_from as f64, 0.0, 9999.0, 1.0, &format!("{INPUT} w-full"))),
        row("Strony do", number_input("hf:to", hf.range_to as f64, 0.0, 9999.0, 1.0, &format!("{INPUT} w-full"))),
        row(
            "Podzbiór",
            select(
                "hf:subset",
                hf.subset.id(),
                &[(Subset::All.id(), "wszystkie"), (Subset::Odd.id(), "nieparzyste"), (Subset::Even.id(), "parzyste")],
                INPUT
            )
        )
    ));
    body.push_str(&format!(
        "<div class=\"rounded-md border border-[#e2e2e2] bg-[#fafafa] px-3 py-2 text-[11.5px] text-[#555]\">Aktywna czcionka: <b>{}</b> · reguły stron: <b>{}</b></div>",
        font_label(hf.font),
        pdfcore::stamp::rule_count(&hf)
    ));
    let footer = format!(
        "<button data-cmd=\"hf:preview\" class=\"mr-auto h-8 rounded-md border border-[#c9c9c9] px-3 text-[12.5px] hover:bg-[#f2f2f2]\">Podgląd na stronie</button>{}{}",
        cancel_button(),
        ok_button("dlg:close", "Gotowe")
    );
    shell("Nagłówek i stopka", "[660px]", body, footer)
}

fn watermark(app: &mut App) -> String {
    let Some(doc) = app.active_doc() else {
        return shell("Znak wodny", "[560px]", "Brak dokumentu.".into(), cancel_button());
    };
    if app.wm_draft.is_none() {
        app.wm_draft = Some(doc.wm.clone().unwrap_or_default());
    }
    let wm = app.wm_draft.clone().unwrap_or_default();
    let mut body = String::new();
    body.push_str(&checkbox("wm:enabled", wm.enabled, "Pokaż znak wodny", "mb-3 flex items-center gap-2 text-[12.5px] font-semibold"));
    body.push_str(&row("Tekst", text_input("wm:text", &wm.text, &format!("{INPUT} flex-1"))));
    body.push_str(&row(
        "Czcionka",
        select(
            "wm:font",
            wm.font.id(),
            &[
                (FontId::Arial.id(), "Arial"),
                (FontId::Times.id(), "Times New Roman"),
                (FontId::Courier.id(), "Courier New"),
                (FontId::Noto.id(), "Noto Sans"),
            ],
            INPUT,
        ),
    ));
    body.push_str(&row("Rozmiar (pt)", number_input("wm:size", wm.size, 6.0, 300.0, 1.0, &format!("{INPUT} w-24"))));
    body.push_str(&row(
        "Kolor",
        format!(
            "<input type=\"color\" data-bind=\"wm:color\" value=\"{}\" class=\"h-8 w-14 cursor-pointer rounded-md border border-[#c9c9c9] bg-white\" />",
            esc(&wm.color)
        ),
    ));
    body.push_str(&row("Krycie %", number_input("wm:opacity", wm.opacity * 100.0, 5.0, 100.0, 5.0, &format!("{INPUT} w-24"))));
    body.push_str(&row("Kąt (stopnie)", number_input("wm:angle", wm.angle, -180.0, 180.0, 5.0, &format!("{INPUT} w-24"))));
    body.push_str(&format!(
        "<div class=\"mb-3 grid grid-cols-2 gap-2\">{}{}</div>",
        row("Strony od", number_input("wm:from", wm.range_from as f64, 0.0, 9999.0, 1.0, &format!("{INPUT} w-full"))),
        row("Strony do", number_input("wm:to", wm.range_to as f64, 0.0, 9999.0, 1.0, &format!("{INPUT} w-full")))
    ));
    body.push_str(&format!(
        "<div class=\"mb-3 flex gap-4\">{}{}</div>",
        checkbox("wm:bold", wm.bold, "Pogrubienie", "flex items-center gap-2"),
        checkbox("wm:italic", wm.italic, "Kursywa", "flex items-center gap-2")
    ));
    body.push_str("<div class=\"rounded-md bg-[#f4f8fe] px-3 py-2 text-[11.5px] text-[#41556b]\">Znak wodny jest wypalany w pliku PDF przy zapisie (widoczny także w innych programach).</div>");
    let footer = format!("<button data-cmd=\"wm:remove\" class=\"mr-auto h-8 rounded-md border border-[#c9c9c9] px-3 text-[12.5px] text-[#d7373f] hover:bg-[#fdecec]\">Usuń znak wodny</button>{}{}", cancel_button(), ok_button("wm:apply", "Zastosuj"));
    shell("Znak wodny", "[600px]", body, footer)
}

fn new_pdf(app: &App) -> String {
    let d = &app.new_pdf;
    let mut body = String::new();
    body.push_str(&row("Nazwa pliku", text_input("newpdf:name", &d.name, &format!("{INPUT} flex-1"))));
    body.push_str(&row(
        "Rozmiar strony",
        select(
            "newpdf:size",
            &d.size,
            &[("a4", "A4 (210 × 297 mm)"), ("a3", "A3 (297 × 420 mm)"), ("a5", "A5 (148 × 210 mm)"), ("letter", "Letter"), ("legal", "Legal")],
            INPUT,
        ),
    ));
    body.push_str(&row(
        "Orientacja",
        select("newpdf:orientation", &d.orientation, &[("portrait", "Pionowa"), ("landscape", "Pozioma")], INPUT),
    ));
    body.push_str(&row("Liczba stron", number_input("newpdf:pages", d.pages, 1.0, 500.0, 1.0, &format!("{INPUT} w-24"))));
    let footer = format!("{}{}", cancel_button(), ok_button("newpdf:create", "Utwórz"));
    shell("Utwórz pusty plik PDF", "[520px]", body, footer)
}

fn save_as(app: &App) -> String {
    let d = &app.save;
    let mut body = String::new();
    body.push_str(&row("Nazwa pliku", text_input("saveas:name", &d.name, &format!("{INPUT} flex-1"))));
    body.push_str(&checkbox("saveas:secure", d.secure, "Zabezpiecz hasłem (szyfrowanie)", "mb-3 flex items-center gap-2 text-[12.5px] font-semibold"));
    if d.secure {
        body.push_str(&section("Hasła"));
        body.push_str(&row("Hasło użytkownika", text_input("saveas:user", &d.user_pw, &format!("{INPUT} flex-1"))));
        body.push_str(&row("Hasło właściciela", text_input("saveas:owner", &d.owner_pw, &format!("{INPUT} flex-1"))));
        body.push_str(&row(
            "Szyfrowanie",
            select("saveas:bits", &d.bits, &[("128", "RC4/AES 128 bitów"), ("256", "AES 256 bitów")], INPUT),
        ));
        body.push_str(&format!("<div class=\"mb-3 flex gap-4\">{}</div>", checkbox("saveas:aes", d.aes, "Użyj AES (nowocześniejsze)", "flex items-center gap-2")));
        body.push_str(&section("Uprawnienia"));
        body.push_str(&format!(
            "<div class=\"mb-3 flex flex-col gap-1.5\">{}{}{}</div>",
            checkbox("saveas:print", d.allow_print, "Zezwalaj na drukowanie", "flex items-center gap-2"),
            checkbox("saveas:copy", d.allow_copy, "Zezwalaj na kopiowanie tekstu", "flex items-center gap-2"),
            checkbox("saveas:modify", d.allow_modify, "Zezwalaj na modyfikacje", "flex items-center gap-2")
        ));
    }
    let footer = format!("{}{}", cancel_button(), ok_button("saveas:ok", "Zapisz"));
    shell("Zapisz jako", "[560px]", body, footer)
}

fn properties(app: &mut App) -> String {
    let Some(doc) = app.active_doc() else {
        return shell("Właściwości", "[540px]", "Brak dokumentu.".into(), cancel_button());
    };
    let meta = doc.meta.clone();
    let pages = doc.pages.len();
    let mut body = String::new();
    body.push_str(&row("Tytuł", text_input("meta:title", &meta.title, &format!("{INPUT} flex-1"))));
    body.push_str(&row("Autor", text_input("meta:author", &meta.author, &format!("{INPUT} flex-1"))));
    body.push_str(&row("Temat", text_input("meta:subject", &meta.subject, &format!("{INPUT} flex-1"))));
    body.push_str(&row("Słowa kluczowe", text_input("meta:keywords", &meta.keywords, &format!("{INPUT} flex-1"))));
    body.push_str(&format!(
        "<div class=\"mt-3 rounded-md border border-[#e2e2e2] bg-[#fafafa] px-3 py-2 text-[11.5px] text-[#555]\">Stron: <b>{pages}</b> · producent: <b>PdfForge (Rust)</b> · silnik: <b>pdfcore</b></div>"
    ));
    let footer = format!("{}{}", cancel_button(), ok_button("dlg:close", "Zamknij"));
    shell("Właściwości dokumentu", "[560px]", body, footer)
}

fn preferences(app: &mut App) -> String {
    let mut body = String::new();
    body.push_str(&row("Rozmiar miniatur (px)", number_input("prefs:thumb", app.prefs.thumb, 90.0, 460.0, 4.0, &format!("{INPUT} w-24"))));
    body.push_str(&row(
        "Domyślny widok",
        select("prefs:view", &app.prefs.default_view, &[("organize", "Organizuj strony"), ("view", "Wyświetl dokument")], INPUT),
    ));
    body.push_str(&row(
        "Motyw",
        select("prefs:theme", &app.prefs.theme, &[("light", "Jasny"), ("dark", "Ciemny (wkrótce)")], INPUT),
    ));
    body.push_str("<div class=\"rounded-md bg-[#f4f8fe] px-3 py-2 text-[11.5px] text-[#41556b]\">Ustawienia są zapisywane lokalnie w przeglądarce.</div>");
    let footer = format!("{}{}", cancel_button(), ok_button("dlg:close", "Zamknij"));
    shell("Preferencje", "[520px]", body, footer)
}

fn help() -> String {
    let body = "<div class=\"space-y-3 leading-relaxed\">
        <p><b>PdfForge</b> – organizuj, edytuj i drukuj pliki PDF. Wszystko dzieje się w przeglądarce: pliki nie są wysyłane na serwer.</p>
        <p><b>Organizuj strony</b> – klikaj miniatury (Ctrl/Shift zaznacza wiele), przeciągaj strony, aby zmienić kolejność, używaj przycisków obok miniatur.</p>
        <p><b>Wyświetl</b> – czytaj dokument, powiększaj, dodawaj komentarze (zakreślenia, notatki, prostokąty) i tekst.</p>
        <p><b>Nagłówek i stopka</b> – numeracja, data, nazwa pliku, numeracja Batesa; reguły dla pojedynczych stron.</p>
        <p><b>Zapis</b> – tworzy prawdziwy plik PDF (z komentarzami, formularzami i szyfrowaniem haseł).</p>
        </div>";
    shell("Pomoc", "[620px]", body.to_string(), ok_button("dlg:close", "Zamknij"))
}

fn shortcuts() -> String {
    let rows: [(&str, &str); 18] = [
        ("Ctrl+O", "Otwórz pliki"),
        ("Ctrl+S", "Zapisz"),
        ("Ctrl+Shift+S", "Zapisz jako"),
        ("Ctrl+P", "Drukuj"),
        ("Ctrl+N", "Nowy plik PDF"),
        ("Ctrl+W", "Zamknij kartę"),
        ("Ctrl+Z / Ctrl+Y", "Cofnij / ponów"),
        ("Ctrl+A", "Zaznacz wszystkie strony"),
        ("Delete", "Usuń zaznaczone strony"),
        ("Ctrl+C / Ctrl+V", "Kopiuj / wklej strony"),
        ("Ctrl+D", "Duplikuj strony"),
        ("Ctrl+F", "Znajdź tekst"),
        ("Ctrl++ / Ctrl+-", "Powiększ / pomniejsz"),
        ("Ctrl+0", "Dopasuj do okna"),
        ("Ctrl+Shift+N", "Narzędzie tekstowe"),
        ("Ctrl+Shift+C", "Komentarze"),
        ("Esc", "Zamknij okno / wyczyść zaznaczenie"),
        ("Page Up / Page Down", "Poprzednia / następna strona"),
    ];
    let mut body = String::from("<div class=\"grid grid-cols-2 gap-x-6 gap-y-1\">");
    for (key, desc) in rows {
        body.push_str(&format!(
            "<div class=\"flex items-center justify-between border-b border-[#f0f0f0] py-1\"><span class=\"text-[#333]\">{}</span><kbd class=\"rounded border border-[#d8d8d8] bg-[#f7f7f7] px-1.5 py-0.5 text-[11px] text-[#444]\">{}</kbd></div>",
            esc(desc),
            esc(key)
        ));
    }
    body.push_str("</div>");
    shell("Skróty klawiszowe", "[680px]", body, ok_button("dlg:close", "Zamknij"))
}

fn about() -> String {
    let body = format!(
        "<div class=\"space-y-3 leading-relaxed\">
        <div class=\"flex items-center gap-3\"><span class=\"flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br from-[#e03a3e] to-[#9c1518] text-[18px] font-black text-white\">Pf</span>
        <div><b class=\"text-[15px]\">PdfForge</b><div class=\"text-[12px] text-[#666]\">wersja 27.0.0 · port Rusta (wasm)</div></div></div>
        <p>Cały program – silnik PDF, układ dokumentu i interfejs – został napisany w Ruście i skompilowany do WebAssembly. Bez zależności zewnętrznych: parser, zapis, renderer SVG, szyfrowanie (RC4/AES), kompresja Flate i DEKODOWANIE PNG/JPEG są zaimplementowane w tym repozytorium.</p>
        <p>Ikony: Lucide (ISC). Czcionki: standardowe fonty PDF (Helvetica/Times/Courier) z kodowaniem Latin-2 dla polskich znaków.</p>
        <p class=\"text-[11.5px] text-[#888]\">Pliki nigdy nie opuszczają komputera – przetwarzanie odbywa się w przeglądarce.</p>
        </div>"
    );
    shell("O programie", "[620px]", body, ok_button("dlg:close", "Zamknij"))
}

fn print_section(title: &str, summary: &str, body: String) -> String {
    format!(
        "<section class=\"border-b border-[#ececec] px-5 py-3\">\
         <div class=\"mb-2 flex items-baseline justify-between gap-2\"><h3 class=\"text-[13px] font-bold text-[#1c1c1c]\">{}</h3><span class=\"truncate text-[11.5px] text-[#777]\">{}</span></div>{}</section>",
        esc(title),
        esc(summary),
        body
    )
}

fn field(label: &str, control: String) -> String {
    format!(
        "<div class=\"mb-2\"><div class=\"mb-1 text-[10.5px] font-semibold uppercase tracking-wide text-[#888]\">{}</div>{}</div>",
        esc(label),
        control
    )
}

fn print(app: &App) -> String {
    let total = app.active_doc().map(|d| d.pages.len()).unwrap_or(0);
    let sel = app.selected_pages().len();
    let idxs = app.print_indices();
    let scope_summary = match app.print.scope.as_str() {
        "current" => format!("Bieżąca strona ({})", app.page + 1),
        "selected" => format!("Zaznaczone strony ({sel})"),
        "range" => format!("Strony {}", if app.print.range.trim().is_empty() { "1-".to_string() } else { app.print.range.clone() }),
        _ => format!("Wszystkie ({total})"),
    };
    let paper_label = match app.print.paper.as_str() {
        "a4" => "A4",
        "letter" => "Letter",
        "legal" => "Legal",
        _ => "Według rozmiaru strony",
    };
    let orient_label = match app.print.orient.as_str() {
        "portrait" => "Pionowa",
        "landscape" => "Pozioma",
        _ => "Automatyczna",
    };
    let color_label = match app.print.color.as_str() {
        "bw" => "Czarno-biały",
        "gray" => "Skala szarości",
        _ => "Kolor",
    };
    let fit_label = match app.print.fit.as_str() {
        "actual" => "Rzeczywisty rozmiar (100%)",
        "shrink" => "Zmniejsz zbyt duże strony",
        "custom" => "Skala własna",
        _ => "Dopasuj do obszaru drukowania",
    };
    let sides_label = if app.print.sides == "duplex" { "Dwustronnie (długa krawędź)" } else { "Jednostronnie" };

    let mut settings = String::new();
    settings.push_str(&print_section(
        "Drukarka",
        if app.print.printer.is_empty() { "Okno systemowe" } else { "Wybrana drukarka" },
        format!(
            "{}<div class=\"mt-1 text-[11.5px] leading-snug text-[#888]\">Lista drukarek jest dostępna w wersji EXE – tutaj drukarkę (lub „Zapisz jako PDF”) wybierzesz w oknie systemowym.</div>",
            select(
                "print:printer",
                &app.print.printer,
                &[("", "Wybierz w oknie drukowania systemu…"), ("pdf", "Zapisz jako PDF")],
                &format!("{INPUT} w-full")
            )
        ),
    ));
    settings.push_str(&print_section(
        "Kopie",
        &format!("{} {}", app.print.copies.round() as i64, if app.print.copies > 1.0 { "kopie" } else { "kopia" }),
        format!(
            "{}{}",
            field(
                "Liczba kopii",
                number_input("print:copies", app.print.copies, 1.0, 99.0, 1.0, &format!("{INPUT} w-24"))
            ),
            checkbox("print:collate", app.print.collate, "Sortuj kopie (1,2,3 … 1,2,3)", "flex items-center gap-2 text-[12.5px]")
        ),
    ));
    settings.push_str(&print_section(
        "Strony do druku",
        &scope_summary,
        format!(
            "{}{}{}",
            field(
                "Zakres",
                select(
                    "print:scope",
                    &app.print.scope,
                    &[
                        ("all", "Wszystkie strony"),
                        ("current", "Bieżąca strona"),
                        ("selected", "Zaznaczone strony"),
                        ("range", "Zakres stron"),
                    ],
                    &format!("{INPUT} w-full")
                )
            ),
            field(
                "Wpisz zakres (np. 1-3, 5, 8-)",
                text_input("print:range", &app.print.range, &format!("{INPUT} w-full"))
            ),
            checkbox("print:reverse", app.print.reverse, "Od ostatniej strony", "flex items-center gap-2 text-[12.5px]")
        ),
    ));
    settings.push_str(&print_section(
        "Papier i orientacja",
        &format!("{paper_label} · {orient_label}"),
        format!(
            "{}{}{}",
            field(
                "Rozmiar papieru",
                select(
                    "print:paper",
                    &app.print.paper,
                    &[
                        ("auto", "Według rozmiaru strony"),
                        ("a4", "A4 (210 × 297 mm)"),
                        ("letter", "Letter (216 × 279 mm)"),
                        ("legal", "Legal (216 × 356 mm)"),
                    ],
                    &format!("{INPUT} w-full")
                )
            ),
            field(
                "Orientacja",
                select(
                    "print:orient",
                    &app.print.orient,
                    &[("auto", "Automatyczna"), ("portrait", "Pionowa"), ("landscape", "Pozioma")],
                    &format!("{INPUT} w-full")
                )
            ),
            field(
                "Drukowanie stron",
                select(
                    "print:sides",
                    &app.print.sides,
                    &[("simplex", "Jednostronnie"), ("duplex", "Dwustronnie (długa krawędź)")],
                    &format!("{INPUT} w-full")
                )
            )
        ),
    ));
    settings.push_str(&print_section(
        "Skala",
        &fit_label,
        format!(
            "{}{}",
            field(
                "Dopasowanie",
                select(
                    "print:fit",
                    &app.print.fit,
                    &[
                        ("fit", "Dopasuj do obszaru drukowania"),
                        ("shrink", "Zmniejsz zbyt duże strony"),
                        ("actual", "Rzeczywisty rozmiar (100%)"),
                        ("custom", "Skala własna"),
                    ],
                    &format!("{INPUT} w-full")
                )
            ),
            field(
                "Skala (%)",
                number_input("print:scale", app.print.scale, 10.0, 400.0, 5.0, &format!("{INPUT} w-24"))
            )
        ),
    ));
    settings.push_str(&print_section(
        "Kolor i znaczniki",
        &format!("{color_label} · {sides_label}"),
        format!(
            "{}{}",
            field(
                "Kolor",
                select(
                    "print:color",
                    &app.print.color,
                    &[("color", "Kolor"), ("gray", "Skala szarości"), ("bw", "Czarno-biały")],
                    &format!("{INPUT} w-full")
                )
            ),
            field(
                "Znaczniki i komentarze",
                select(
                    "print:markup",
                    &app.print.markup,
                    &[
                        ("print", "Jak w pliku (flagi wydruku)"),
                        ("all", "Wszystko jak na ekranie"),
                        ("document", "Sam dokument (bez adnotacji)"),
                    ],
                    &format!("{INPUT} w-full")
                )
            )
        ),
    ));

    // ---- podgląd
    let mut preview = String::new();
    preview.push_str("<div class=\"flex min-h-0 min-w-0 flex-1 flex-col bg-[#f2f2f2] p-5\">");
    preview.push_str(&format!(
        "<div class=\"mb-2 flex items-baseline justify-between text-[12.5px] text-[#444]\"><span>Podgląd: <b class=\"text-[#111]\">{}</b> {}</span><span class=\"text-[#666]\">{} str.</span></div>",
        idxs.len(),
        if idxs.len() == 1 { "strona" } else { "stron" },
        idxs.len()
    ));
    preview.push_str("<div class=\"pc-scroll flex min-h-0 flex-1 flex-col items-center gap-3 overflow-y-auto rounded-lg border border-[#dcdcdc] bg-[#e9e9e9] p-4\">");
    if let Some(doc) = app.active_doc() {
        for idx in idxs.iter().take(12) {
            if let Some(page) = doc.pages.get(*idx) {
                let key = app.page_svg_key(page).unwrap_or_default();
                let filter = match app.print.color.as_str() {
                    "gray" => "filter:grayscale(1)",
                    "bw" => "filter:grayscale(1) contrast(1.6)",
                    _ => "",
                };
                preview.push_str(&format!(
                    "<div class=\"w-full max-w-[300px]\"><div class=\"mb-1 text-[11px] text-[#666]\">Strona {} z {}</div><div class=\"overflow-hidden rounded-sm border border-[#c9c9c9] bg-white shadow-[0_1px_4px_rgba(0,0,0,0.25)]\">",
                    idx + 1,
                    total
                ));
                if key.is_empty() {
                    preview.push_str("<div class=\"flex h-[180px] items-center justify-center text-[11px] text-[#999]\">Pusta strona</div>");
                } else {
                    preview.push_str(&format!(
                        "<img data-svg=\"{key}\" alt=\"Strona {}\" style=\"width:100%;display:block;{}\" />",
                        idx + 1,
                        filter
                    ));
                }
                preview.push_str("</div></div>");
            }
        }
        if idxs.len() > 12 {
            preview.push_str(&format!("<div class=\"text-[11.5px] text-[#777]\">… i {} więcej stron</div>", idxs.len() - 12));
        }
    }
    preview.push_str("</div>");
    preview.push_str("<p class=\"mt-2 text-[11.5px] leading-snug text-[#888]\">Wydruk zawiera Twoje zmiany: kolejność i obrót stron, edytowany tekst, nagłówek, stopkę i numerację. W oknie drukarki wybierz drukarkę lub „Zapisz jako PDF”.</p>");
    preview.push_str("</div>");

    let footer = format!(
        "<div class=\"mr-auto flex items-center gap-2 text-[11.5px] text-[#777]\">{} stron w wydruku</div>{}<button data-cmd=\"print:pdf\" class=\"h-8 rounded-md border border-[#c9c9c9] bg-white px-4 text-[12.5px] text-[#333] hover:bg-[#f2f2f2]\">Zapisz jako PDF</button>{}",
        idxs.len(),
        cancel_button(),
        ok_button("print:go", "Drukuj")
    );

    let body = format!(
        "<div class=\"flex min-h-[440px] items-stretch\"><div class=\"pc-scroll w-[400px] shrink-0 overflow-y-auto border-r border-[#e3e3e3]\">{settings}</div>{preview}</div>"
    );
    shell("Drukowanie", "[980px]", body, footer)
}

fn numbering(app: &mut App) -> String {
    let total = app.active_doc().map(|d| d.pages.len()).unwrap_or(0);
    if app.num_sel.len() != total {
        app.num_sel = vec![true; total];
    }
    let mut left = String::new();
    left.push_str(&print_section(
        "Format numeru",
        &app.num.fmt,
        {
            let mut buttons = String::from("<div class=\"mb-2 flex flex-wrap gap-1.5\">");
            for (_, label, tpl) in NUMBER_FORMATS {
                let active = app.num.fmt == tpl;
                buttons.push_str(&format!(
                    "<button data-cmd=\"num:tpl:{}\" class=\"rounded-md border px-2 py-1 text-[11.5px] {} \">{}</button>",
                    esc(tpl),
                    if active { "border-[#1473e6] bg-[#e6f0fd] font-semibold text-[#0b4fa8]" } else { "border-[#d6d6d6] bg-white text-[#333] hover:border-[#1473e6] hover:bg-[#f4f8fe]" },
                    esc(label)
                ));
            }
            buttons.push_str("</div>");
            buttons
        },
    ));
    left.push_str(&print_section(
        "Pozycja",
        match app.num.zone.as_str() {
            "header-l" => "Góra, lewo",
            "header-c" => "Góra, środek",
            "header-r" => "Góra, prawo",
            "footer-l" => "Dół, lewo",
            "footer-r" => "Dół, prawo",
            _ => "Dół, środek",
        },
        {
            let mut grid = String::from("<div class=\"inline-grid grid-cols-3 gap-1\">");
            for zone in ["header-l", "header-c", "header-r", "footer-l", "footer-c", "footer-r"] {
                let active = app.num.zone == zone;
                grid.push_str(&format!(
                    "<button data-cmd=\"num:zone:{zone}\" title=\"{}\" class=\"h-8 w-12 rounded-md border text-[11px] {} \">{}</button>",
                    zone.replace('-', " "),
                    if active { "border-[#1473e6] bg-[#e6f0fd] font-semibold text-[#0b4fa8]" } else { "border-[#d6d6d6] bg-white text-[#666] hover:border-[#1473e6]" },
                    if zone.starts_with("header") { "góra" } else { "dół" }
                ));
            }
            grid.push_str("</div>");
            grid
        },
    ));
    left.push_str(&print_section(
        "Styl numeru",
        if app.num.style == "arabic" { "1, 2, 3" } else if app.num.style == "alpha" { "a, b, c" } else if app.num.style == "ALPHA" { "A, B, C" } else if app.num.style == "ROMAN" { "I, II, III" } else { "i, ii, iii" },
        {
            let mut out = String::from("<div class=\"flex flex-wrap gap-1.5\">");
            for (id, label) in [("arabic", "1, 2, 3"), ("roman", "i, ii, iii"), ("ROMAN", "I, II, III"), ("alpha", "a, b, c"), ("ALPHA", "A, B, C")] {
                let active = app.num.style == id;
                out.push_str(&format!(
                    "<button data-cmd=\"num:style:{id}\" class=\"rounded-md border px-2 py-1 text-[11.5px] {} \">{}</button>",
                    if active { "border-[#1473e6] bg-[#e6f0fd] font-semibold text-[#0b4fa8]" } else { "border-[#d6d6d6] bg-white text-[#333] hover:border-[#1473e6]" },
                    esc(label)
                ));
            }
            out.push_str("</div>");
            out
        },
    ));
    left.push_str(&print_section(
        "Wygląd",
        &format!("{} pt · {}", trim_num(app.num.size), app.num.color),
        format!(
            "{}{}{}",
            field("Zacznij od numeru", number_input("num:start", app.num.start, 0.0, 9999.0, 1.0, &format!("{INPUT} w-24"))),
            field("Rozmiar (pt)", number_input("num:size", app.num.size, 4.0, 72.0, 1.0, &format!("{INPUT} w-24"))),
            checkbox("num:bold", app.num.bold, "Pogrubienie", "flex items-center gap-2 text-[12.5px]")
        ),
    ));
    let scope_summary: String = match app.num.scope.as_str() {
        "range" => format!(
            "Strony {}",
            if app.num.range.trim().is_empty() { "1-".to_string() } else { app.num.range.clone() }
        ),
        "selected" => "Zaznaczone na liście".to_string(),
        _ => format!("Wszystkie ({total})"),
    };
    left.push_str(&print_section(
        "Zakres",
        &scope_summary,
        format!(
            "{}{}",
            field(
                "Stosuj do",
                select(
                    "num:scope-picker",
                    &app.num.scope,
                    &[("all", "Wszystkich stron"), ("selected", "Zaznaczonych stron"), ("range", "Zakresu stron")],
                    &format!("{INPUT} w-full")
                )
            ),
            field("Zakres (np. 1-3, 5)", text_input("num:range", &app.num.range, &format!("{INPUT} w-full")))
        ),
    ));

    // lista stron z numerami
    let mut pages = String::new();
    pages.push_str("<div class=\"flex min-h-0 min-w-0 flex-1 flex-col bg-[#f2f2f2] p-5\">");
    pages.push_str(&format!(
        "<div class=\"mb-2 flex items-center justify-between text-[12.5px] text-[#444]\"><span>Strony z numeracją: <b>{}</b> z {total}</span><span class=\"flex gap-1\"><button data-cmd=\"num:sel-all\" class=\"rounded border border-[#c9c9c9] bg-white px-2 py-1 text-[11.5px] hover:bg-[#f3f3f3]\">Zaznacz wszystkie</button><button data-cmd=\"num:sel-none\" class=\"rounded border border-[#c9c9c9] bg-white px-2 py-1 text-[11.5px] hover:bg-[#f3f3f3]\">Odznacz</button></span></div>",
        app.num_sel.iter().filter(|v| **v).count()
    ));
    pages.push_str("<div class=\"pc-scroll flex min-h-0 flex-1 flex-wrap content-start gap-3 overflow-y-auto rounded-lg border border-[#dcdcdc] bg-[#e9e9e9] p-4\">");
    if let Some(doc) = app.active_doc() {
        for idx in 0..total {
            let on = *app.num_sel.get(idx).unwrap_or(&false);
            let key = doc.pages.get(idx).and_then(|p| app.page_svg_key(p)).unwrap_or_default();
            pages.push_str(&format!(
                "<button data-cmd=\"num:sel:{idx}\" title=\"Strona {}\" class=\"flex flex-col items-center gap-1 rounded-md p-1 transition-colors {}\">",
                idx + 1,
                if on { "bg-[#d6e6fb] ring-2 ring-[#1473e6]" } else { "hover:bg-black/[0.045]" }
            ));
            pages.push_str("<span class=\"flex h-[92px] w-[68px] items-center justify-center overflow-hidden rounded-sm border border-[#cfcfcf] bg-white shadow-sm\">");
            if key.is_empty() {
                pages.push_str("<span class=\"text-[10px] text-[#999]\">pusta</span>");
            } else {
                pages.push_str(&format!("<img data-svg=\"{key}\" alt=\"Strona {}\" class=\"h-full w-full object-contain\" />", idx + 1));
            }
            pages.push_str("</span>");
            pages.push_str(&format!(
                "<span class=\"flex h-[18px] min-w-[22px] items-center justify-center rounded-full px-1 text-[11px] font-semibold tabular-nums {}\">{}</span>",
                if on { "bg-[#1473e6] text-white" } else { "text-[#555]" },
                idx + 1
            ));
            pages.push_str("</button>");
        }
    }
    pages.push_str("</div>");
    pages.push_str("<p class=\"mt-2 text-[11.5px] leading-snug text-[#888]\">Numeracja jest częścią nagłówka i stopki – zobaczysz ją na stronach, na wydruku i w zapisanym PDF.</p></div>");

    let footer = format!(
        "<button data-cmd=\"num:clear\" class=\"mr-auto h-8 rounded-md border border-[#c9c9c9] bg-white px-3 text-[12.5px] text-[#a03a2b] hover:bg-[#fdecec]\">Usuń numerację</button>{}<button data-cmd=\"dlg:hf\" class=\"h-8 rounded-md border border-[#c9c9c9] bg-white px-3 text-[12.5px] text-[#333] hover:bg-[#f2f2f2]\">Więcej opcji…</button>{}",
        cancel_button(),
        ok_button("num:apply", "Zastosuj")
    );
    let body = format!(
        "<div class=\"flex min-h-[440px] items-stretch\"><div class=\"pc-scroll w-[360px] shrink-0 overflow-y-auto border-r border-[#e3e3e3]\">{left}</div>{pages}</div>"
    );
    shell("Numeracja stron", "[980px]", body, footer)
}

fn merge(app: &mut App) -> String {
    if app.merge_selected.len() != app.docs.len() {
        app.merge_selected = vec![true; app.docs.len()];
    }
    let mut body = String::new();
    body.push_str(&row("Nazwa nowego pliku", text_input("merge:name", &app.merge_name, &format!("{INPUT} flex-1"))));
    body.push_str(&section("Pliki do połączenia"));
    body.push_str("<div class=\"mb-3 flex flex-col gap-1\">");
    for (idx, doc) in app.docs.iter().enumerate() {
        body.push_str(&format!(
            "<label class=\"flex items-center gap-2 rounded-md border border-[#e2e2e2] px-2 py-1.5\"><input type=\"checkbox\" data-bind=\"merge:{idx}\"{} class=\"h-3.5 w-3.5 accent-[#1473e6]\"/><span class=\"flex-1 truncate\">{}</span><span class=\"text-[11px] text-[#777]\">{} str.</span></label>",
            if *app.merge_selected.get(idx).unwrap_or(&false) { " checked" } else { "" },
            esc(&doc.name),
            doc.pages.len()
        ));
    }
    body.push_str("</div>");
    let footer = format!("{}{}", cancel_button(), ok_button("merge:ok", "Połącz"));
    shell("Połącz pliki", "[560px]", body, footer)
}

fn url(app: &App) -> String {
    let mut body = String::new();
    body.push_str(&row("Adres pliku PDF", text_input("url:value", &app.url_draft, &format!("{INPUT} flex-1"))));
    body.push_str("<div class=\"rounded-md bg-[#fff8e6] px-3 py-2 text-[11.5px] leading-relaxed text-[#6b5200]\">Link musi pozwalać na pobranie pliku (np. bezpośredni link OneDrive/Dysk Google). Plik jest pobierany przez przeglądarkę i przetwarzany lokalnie.</div>");
    let footer = format!("{}{}", cancel_button(), ok_button("url:ok", "Otwórz"));
    shell("Otwórz z adresu URL", "[560px]", body, footer)
}

fn insert_pages(app: &App) -> String {
    let mut body = String::new();
    body.push_str(&row("Liczba pustych stron", number_input("insert:count", app.insert_count, 1.0, 100.0, 1.0, &format!("{INPUT} w-24"))));
    let footer = format!("{}{}", cancel_button(), ok_button("insert:ok", "Wstaw"));
    shell("Wstaw pustą stronę", "[460px]", body, footer)
}

fn open_password(app: &App) -> String {
    let mut body = String::new();
    body.push_str("<div class=\"mb-3 text-[12.5px] leading-relaxed text-[#444]\">Ten plik PDF jest zabezpieczony hasłem. Wpisz hasło (użytkownika lub właściciela), aby go otworzyć.</div>");
    body.push_str(&row(
        "Hasło",
        format!(
            "<input type=\"password\" data-bind=\"pw:value\" data-focus=\"pw:value\" value=\"{}\" class=\"{} flex-1\" />",
            esc(&app.password_prompt),
            INPUT
        ),
    ));
    let footer = format!("{}{}", cancel_button(), ok_button("pw:ok", "Otwórz"));
    shell("Plik zabezpieczony hasłem", "[520px]", body, footer)
}
