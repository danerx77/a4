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

fn print(app: &App) -> String {
    let mut body = String::new();
    body.push_str(&row(
        "Zakres",
        select(
            "print:range",
            &app.print_pages,
            &[("all", "Wszystkie strony"), ("current", "Bieżąca strona")],
            INPUT,
        ),
    ));
    body.push_str("<div class=\"rounded-md bg-[#f4f8fe] px-3 py-2 text-[11.5px] leading-relaxed text-[#41556b]\">Drukowanie korzysta z okna druku przeglądarki: strony są rysowane wektorowo (SVG), więc wydruk jest ostry. W oknie druku wybierz „Zapisz jako PDF”, jeśli chcesz plik.</div>");
    let footer = format!("{}{}", cancel_button(), ok_button("print:go", "Drukuj"));
    shell("Drukuj", "[520px]", body, footer)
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
