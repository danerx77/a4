//! UI rendering – the Rust counterpart of `App.tsx`, `MenuBar.tsx`,
//! `TabBar.tsx`, `ToolStrip.tsx`, `OrganizeView.tsx`, `PageGrid.tsx` and
//! `ViewerView.tsx`. Class strings are kept identical to the React sources.

use pdfcore::spec::{AnnotKind, PageItem};
use pdfcore::stamp::strip_pdf_ext;

use crate::app::{App, Mode};
use crate::dialogs;
use crate::html::{btn, esc, icon, icon_c, pct, sep, trim_num};
use crate::icons;
use crate::model::{page_dims, plural_pages};
use crate::samples_info;

pub struct MenuItem {
    pub label: &'static str,
    pub hint: &'static str,
    pub cmd: &'static str,
    pub disabled: bool,
    pub header: bool,
}

fn item(label: &'static str, cmd: &'static str) -> MenuItem {
    MenuItem { label, hint: "", cmd, disabled: false, header: false }
}

fn hint(label: &'static str, hint: &'static str, cmd: &'static str) -> MenuItem {
    MenuItem { label, hint, cmd, disabled: false, header: false }
}

fn header(label: &'static str) -> MenuItem {
    MenuItem { label, hint: "", cmd: "", disabled: true, header: true }
}

pub fn menus(app: &App) -> Vec<(&'static str, Vec<MenuItem>)> {
    let has = app.has_doc();
    let sel = app.selected_pages().len();
    let organize = app.mode == Mode::Organize;
    let mut plik = vec![
        hint("Otwórz…", "Ctrl+O", "open"),
        item("Otwórz z adresu URL (chmura, OneDrive)…", "dlg:url"),
        header("Utwórz"),
        hint("Pusty plik PDF…", "Ctrl+N", "dlg:newpdf"),
        item("Połącz pliki…", "dlg:merge"),
        item("Przykład: Raport kwartalny Q3", "sample:report"),
        item("Przykład: Umowa ramowa", "sample:contract"),
        item("Przykład: Prezentacja produktu", "sample:deck"),
        header("Zapisz"),
        hint("Zapisz", "Ctrl+S", "save"),
        hint("Zapisz jako…", "Ctrl+Shift+S", "dlg:saveas"),
        item("Zabezpiecz hasłem (szyfrowanie)…", "dlg:secure"),
        header("Drukuj i dziel"),
        hint("Drukuj…", "Ctrl+P", "dlg:print"),
        item("Podziel dokument (wyciągnij zaznaczone)", "extract"),
        header("Okno"),
        hint("Zamknij", "Ctrl+W", "close"),
        item("Zamknij wszystko", "close-all"),
        item("Ostatnio otwierane pliki", "home"),
        item("Preferencje…", "dlg:prefs"),
    ];
    if !has {
        for it in plik.iter_mut() {
            if it.header || it.cmd == "open" || it.cmd == "dlg:url" || it.cmd == "dlg:newpdf" || it.cmd == "dlg:merge" || it.cmd.starts_with("sample:") || it.cmd == "home" || it.cmd == "dlg:prefs" {
                continue;
            }
            it.disabled = true;
        }
    }
    let edycja = vec![
        MenuItem { label: "Cofnij", hint: "Ctrl+Z", cmd: "undo", disabled: app.undo.is_empty(), header: false },
        MenuItem { label: "Ponów", hint: "Ctrl+Y", cmd: "redo", disabled: app.redo.is_empty(), header: false },
        MenuItem { label: "Zaznacz wszystkie strony", hint: "Ctrl+A", cmd: "sel:all", disabled: !has, header: false },
        MenuItem { label: "Wyczyść zaznaczenie", hint: "Esc", cmd: "sel:none", disabled: sel == 0, header: false },
        header("Strony"),
        MenuItem { label: "Kopiuj strony", hint: "Ctrl+C", cmd: "copy", disabled: sel == 0, header: false },
        MenuItem { label: "Wklej strony", hint: "Ctrl+V", cmd: "paste", disabled: app.clipboard.is_empty(), header: false },
        MenuItem { label: "Duplikuj", hint: "Ctrl+D", cmd: "dup", disabled: sel == 0, header: false },
        MenuItem { label: "Usuń", hint: "Del", cmd: "del", disabled: sel == 0, header: false },
        MenuItem { label: "Obróć w lewo", hint: "Ctrl+[", cmd: "rot:ccw", disabled: sel == 0, header: false },
        MenuItem { label: "Obróć w prawo", hint: "Ctrl+]", cmd: "rot:cw", disabled: sel == 0, header: false },
        header("Tekst i komentarze"),
        MenuItem { label: "Narzędzie tekstowe", hint: "", cmd: "tool:text", disabled: !has, header: false },
        MenuItem { label: "Dodaj komentarz", hint: "", cmd: "tool:comment", disabled: !has, header: false },
        MenuItem { label: "Znajdź tekst…", hint: "Ctrl+F", cmd: "find:open", disabled: !has || organize, header: false },
    ];
    let strona = vec![
        MenuItem { label: "Obróć w lewo", hint: "", cmd: "rot:ccw", disabled: sel == 0, header: false },
        MenuItem { label: "Obróć w prawo", hint: "", cmd: "rot:cw", disabled: sel == 0, header: false },
        header("Wstaw"),
        MenuItem { label: "Wstaw pustą stronę", hint: "", cmd: "insert-blank", disabled: !has, header: false },
        MenuItem { label: "Przenieś na początek", hint: "", cmd: "move-start", disabled: sel == 0, header: false },
        MenuItem { label: "Przenieś na koniec", hint: "", cmd: "move-end", disabled: sel == 0, header: false },
        header("Wyciągnij"),
        MenuItem { label: "Nowy plik z zaznaczonych stron", hint: "", cmd: "extract", disabled: sel == 0, header: false },
        MenuItem { label: "Połącz pliki…", hint: "", cmd: "dlg:merge", disabled: !has, header: false },
        header("Numeracja"),
        MenuItem { label: "Numeracja stron… (numer na każdej stronie)", hint: "", cmd: "dlg:numbering", disabled: !has, header: false },
        MenuItem { label: "Nagłówek i stopka…", hint: "Ctrl+Alt+H", cmd: "dlg:hf", disabled: !has, header: false },
        MenuItem { label: "Znak wodny…", hint: "", cmd: "dlg:wm", disabled: !has, header: false },
    ];
    let widok = vec![
        MenuItem { label: "Organizuj strony", hint: "", cmd: "mode:organize", disabled: !has, header: false },
        MenuItem { label: "Wyświetl dokument", hint: "", cmd: "mode:view", disabled: !has, header: false },
        header("Powiększenie"),
        MenuItem { label: "Powiększ", hint: "Ctrl++", cmd: "zoom:in", disabled: !has, header: false },
        MenuItem { label: "Pomniejsz", hint: "Ctrl+-", cmd: "zoom:out", disabled: !has, header: false },
        MenuItem { label: "Dopasuj do okna", hint: "Ctrl+0", cmd: "zoom:fit", disabled: !has, header: false },
        MenuItem { label: "Rzeczywisty rozmiar (100%)", hint: "", cmd: "zoom:100", disabled: !has, header: false },
        header("Panele"),
        MenuItem { label: "Komentarze", hint: "", cmd: "sidebar", disabled: !has, header: false },
        MenuItem { label: "Znajdź tekst…", hint: "Ctrl+F", cmd: "find:open", disabled: !has || organize, header: false },
    ];
    let narzedzia = vec![
        MenuItem { label: "Połącz pliki…", hint: "", cmd: "dlg:merge", disabled: false, header: false },
        MenuItem { label: "Wyciągnij zaznaczone strony", hint: "", cmd: "extract", disabled: sel == 0, header: false },
        MenuItem { label: "Nagłówek i stopka…", hint: "", cmd: "dlg:hf", disabled: !has, header: false },
        MenuItem { label: "Znak wodny…", hint: "", cmd: "dlg:wm", disabled: !has, header: false },
        MenuItem { label: "Numeracja stron… (numer na każdej stronie)", hint: "", cmd: "dlg:numbering", disabled: !has, header: false },
        MenuItem { label: "Zabezpiecz hasłem…", hint: "", cmd: "dlg:secure", disabled: !has, header: false },
        MenuItem { label: "Drukuj…", hint: "", cmd: "dlg:print", disabled: !has, header: false },
    ];
    let dokument = vec![
        MenuItem { label: "Właściwości dokumentu…", hint: "", cmd: "dlg:props", disabled: !has, header: false },
        MenuItem { label: "Metadane (tytuł, autor, słowa kluczowe)…", hint: "", cmd: "dlg:props", disabled: !has, header: false },
        MenuItem { label: "Kompresja i optymalizacja", hint: "", cmd: "notify:Kompresja:Treść jest już zapisywana z kompresją Flate.", disabled: !has, header: false },
        MenuItem { label: "Statystyki dokumentu", hint: "", cmd: "stats", disabled: !has, header: false },
    ];
    let pomoc = vec![
        MenuItem { label: "Skróty klawiszowe…", hint: "", cmd: "dlg:shortcuts", disabled: false, header: false },
        MenuItem { label: "Pomoc…", hint: "F1", cmd: "dlg:help", disabled: false, header: false },
        MenuItem { label: "O programie PdfForge", hint: "", cmd: "dlg:about", disabled: false, header: false },
    ];
    vec![
        ("Plik", plik),
        ("Edycja", edycja),
        ("Strona", strona),
        ("Widok", widok),
        ("Narzędzia", narzedzia),
        ("Dokument", dokument),
        ("Pomoc", pomoc),
    ]
}

pub fn render_root(app: &mut App) -> String {
    let mut out = String::with_capacity(64 * 1024);
    out.push_str("<div class=\"relative flex h-screen w-screen flex-col overflow-hidden bg-[#ececec] text-[13px] text-[#2c2c2c]\">");
    out.push_str(&tabbar(app));
    out.push_str(&menubar(app));
    if app.has_doc() && !app.home {
        out.push_str(&toolstrip(app));
    }
    if app.docs.is_empty() || app.home {
        out.push_str(&home(app));
    } else if app.mode == Mode::Organize {
        match app.second {
            Some(second) if second < app.docs.len() && second != app.active => {
                let main_html = organize(app);
                let first = app.active;
                app.active = second;
                let second_html = organize(app).replace("data-cmd=\"", "data-cmd=\"two:");
                app.active = first;
                out.push_str("<div class=\"flex min-h-0 flex-1 bg-[#ececec]\">");
                out.push_str("<section class=\"relative flex min-w-0 flex-1 flex-col\">");
                out.push_str(&main_html);
                out.push_str("</section><section class=\"relative flex min-w-0 flex-1 flex-col border-l-2 border-[#c4c4c4]\">");
                out.push_str(&second_html);
                out.push_str("</section></div>");
            }
            _ => out.push_str(&organize(app)),
        }
    } else {
        out.push_str(&viewer(app));
    }
    if let Some(dialog) = app.dialog.clone() {
        out.push_str(&dialogs::render(app, &dialog));
    }
    if app.tools_open {
        out.push_str(&all_tools_panel(app));
    }
    if app.palette {
        out.push_str(&palette(app));
    }
    if app.find_open && !app.has_doc() {
        app.find_open = false;
    }
    if let Some(toast) = &app.toast {
        let msg = toast.msg.clone();
        out.push_str(&format!(
            "<div class=\"fixed bottom-6 left-1/2 z-[120] flex -translate-x-1/2 items-center gap-4 rounded-lg bg-[#2b2b2b] px-4 py-2.5 text-[13px] text-white shadow-xl\"><span>{}</span><span class=\"font-semibold text-[#7db7ff]\">OK</span></div>",
            esc(&msg)
        ));
    }
    out.push_str("</div>");
    out.push_str(&print_area(app));
    out
}

fn logo(app: &App) -> String {
    format!(
        "<button type=\"button\" data-cmd=\"home\" title=\"Ekran główny (pliki zostają otwarte – wrócisz do nich z karty)\" class=\"flex h-[38px] shrink-0 items-center gap-2 border-b border-[#cdcdcd] bg-[#e3e3e3] pl-3 pr-2 hover:bg-[#d9d9d9]\">\
         <img src=\"icon.png\" alt=\"\" width=\"24\" height=\"24\" class=\"h-6 w-6 rounded-md\" draggable=\"false\">\
         <span class=\"hidden text-[13px] font-bold tracking-tight text-[#2a2a2a] sm:inline\">PdfForge</span>{}</button>",
        if app.docs.is_empty() { String::new() } else { icon_c("House", 14, "text-[#555]") }
    )
}

fn tabbar(app: &App) -> String {
    let mut out = String::from("<div class=\"flex shrink-0\">");
    out.push_str(&logo(app));
    out.push_str("<div class=\"min-w-0 flex-1\"><div class=\"relative flex h-[38px] shrink-0 items-end gap-0.5 overflow-x-auto overflow-y-hidden border-b border-[#cdcdcd] bg-[#e3e3e3] px-2 pt-1.5\">");
    for (idx, doc) in app.docs.iter().enumerate() {
        let is_active = idx == app.active;
        let is_second = app.second == Some(idx);
        let cls = if is_active {
            "group relative flex h-[31px] max-w-[230px] shrink-0 cursor-default items-center gap-2 rounded-t-lg border px-3 text-[12.5px] transition-colors z-10 -mb-px border-[#cdcdcd] border-b-white bg-white text-[#1e1e1e]"
        } else {
            "group relative flex h-[31px] max-w-[230px] shrink-0 cursor-default items-center gap-2 rounded-t-lg border px-3 text-[12.5px] transition-colors border-transparent text-[#555] hover:bg-white/60"
        };
        out.push_str(&format!(
            "<div role=\"tab\" aria-selected=\"{}\" data-cmd=\"tab:{idx}\" title=\"{}\" class=\"{cls}\">{}<span class=\"min-w-0 truncate\">{}</span>",
            if is_active { "true" } else { "false" },
            esc(&doc.name),
            icon_c("FileText", 15, "shrink-0 text-[#d7373f]"),
            esc(&doc.name)
        ));
        if app.second.is_some() && (is_active || is_second) {
            out.push_str(&format!(
                "<span class=\"flex h-4 w-4 shrink-0 items-center justify-center rounded bg-[#1473e6] text-[10px] font-bold text-white\">{}</span>",
                if is_active { 1 } else { 2 }
            ));
        }
        out.push_str("<span class=\"relative flex h-4 w-4 shrink-0 items-center justify-center\">");
        if doc.dirty {
            out.push_str("<span class=\"absolute h-2 w-2 rounded-full bg-[#1473e6] transition-opacity group-hover:opacity-0\"></span>");
        }
        out.push_str(&format!(
            "<button data-cmd=\"tab-close:{idx}\" class=\"absolute flex h-4 w-4 items-center justify-center rounded hover:bg-black/10 {}\" title=\"Zamknij\">{}</button></span></div>",
            if doc.dirty { "opacity-0 group-hover:opacity-100" } else if is_active { "opacity-100" } else { "opacity-0 group-hover:opacity-100" },
            icon("X", 12)
        ));
    }
    out.push_str(&format!(
        "<button data-cmd=\"tab-menu\" title=\"Nowy plik: utwórz pusty PDF, połącz pliki albo otwórz\" class=\"relative mb-0.5 flex h-[27px] shrink-0 items-center justify-center gap-1.5 rounded-md px-2 text-[12px] text-[#555] transition-colors hover:bg-white/70\">{}</button>",
        icon("Plus", 16)
    ));
    if app.tab_menu {
        out.push_str("<div class=\"fixed inset-0 z-[95]\" data-cmd=\"tab-menu\"></div>");
        out.push_str("<div class=\"absolute left-2 top-[38px] z-[96] w-[230px] rounded-lg border border-[#d0d0d0] bg-white py-1.5 shadow-[0_6px_24px_rgba(0,0,0,0.22)]\">");
        for (ic, label, cmd) in [
            ("FilePlus2", "Utwórz plik PDF", "dlg:newpdf"),
            ("Combine", "Połącz pliki", "dlg:merge"),
            ("FileText", "Otwórz pliki", "open"),
        ] {
            out.push_str(&format!(
                "<button data-cmd=\"{cmd}\" class=\"flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-[13px] text-[#222] hover:bg-[#e8f0fb]\"><span class=\"text-[#444]\">{}</span><span class=\"flex-1\">{}</span></button>",
                icon(ic, 15),
                esc(label)
            ));
        }
        out.push_str("</div>");
    }
    out.push_str("</div></div></div>");
    out
}

fn menubar(app: &App) -> String {
    let mut out = String::new();
    out.push_str("<div class=\"relative z-[60] flex h-[34px] shrink-0 items-center gap-0.5 border-b border-[#d4d4d4] bg-white px-2\">");
    for (idx, (name, items)) in menus(app).iter().enumerate() {
        let open = app.menu == Some(idx);
        out.push_str(&format!(
            "<div class=\"relative\"><button data-cmd=\"menu:{idx}\" class=\"h-[26px] rounded-md px-3 text-[13px] {}\">{}</button>",
            if open { "bg-[#1473e6] text-white" } else { "text-[#222] hover:bg-[#ececec]" },
            esc(name)
        ));
        if open {
            out.push_str("<div class=\"absolute left-0 top-full z-[90] mt-px min-w-[280px] overflow-y-auto overscroll-contain rounded-lg border border-[#d0d0d0] bg-white py-1 shadow-[0_6px_24px_rgba(0,0,0,0.22)]\" style=\"max-height:calc(100vh - 120px)\">");
            for it in items {
                if it.header {
                    out.push_str(&format!(
                        "<div class=\"px-4 pb-0.5 pt-2 text-[10.5px] font-semibold uppercase tracking-wide text-[#999]\">{}</div>",
                        esc(it.label)
                    ));
                    continue;
                }
                let cls = if it.disabled {
                    "flex w-full items-center gap-2 px-4 py-[5px] text-left cursor-default text-[#a4a4a4]"
                } else {
                    "flex w-full items-center gap-2 px-4 py-[5px] text-left text-[#1f1f1f] hover:bg-[#e8f0fb]"
                };
                out.push_str(&format!(
                    "<button data-cmd=\"{}\"{} class=\"{cls}\"><span class=\"w-3.5 shrink-0\"></span><span class=\"max-w-[340px] flex-1 truncate whitespace-nowrap\">{}</span>{}<span class=\"ml-8 whitespace-nowrap text-[12px] text-[#777]\">{}</span></button>",
                    it.cmd,
                    if it.disabled { " disabled" } else { "" },
                    esc(it.label),
                    if it.hint.is_empty() { String::new() } else { String::new() },
                    esc(it.hint)
                ));
            }
            out.push_str("</div>");
        }
        out.push_str("</div>");
    }
    out.push_str("<div class=\"mx-3 h-4 w-px bg-[#d8d8d8]\"></div>");
    out.push_str("<div class=\"flex h-full items-stretch gap-5 text-[13px]\">");
    let tools_cls = if app.tools_open { "border-b-2 px-0.5 font-medium border-[#1473e6] text-[#1473e6]" } else { "border-b-2 border-transparent px-0.5 text-[#222] hover:border-[#bbb]" };
    out.push_str(&format!("<button data-cmd=\"tools\" class=\"{tools_cls}\">Wszystkie narzędzia</button>"));
    let has = app.has_doc();
    let edycja_cls = if app.text_tool && app.mode == Mode::View {
        "border-b-2 px-0.5 border-[#222] font-medium text-[#222]"
    } else if has {
        "border-b-2 border-transparent px-0.5 text-[#555] hover:border-[#bbb]"
    } else {
        "border-b-2 border-transparent px-0.5 text-[#aaa]"
    };
    out.push_str(&format!("<button data-cmd=\"tool:text\"{} class=\"{edycja_cls}\">Edycja</button>", if has { "" } else { " disabled" }));
    let kom_cls = if app.comment_tool && app.mode == Mode::View {
        "border-b-2 px-0.5 border-[#222] font-medium text-[#222]"
    } else if has {
        "border-b-2 border-transparent px-0.5 text-[#555] hover:border-[#bbb]"
    } else {
        "border-b-2 border-transparent px-0.5 text-[#aaa]"
    };
    out.push_str(&format!("<button data-cmd=\"tool:comment\"{} class=\"{kom_cls}\">Komentarze</button>", if has { "" } else { " disabled" }));
    out.push_str("<button disabled class=\"cursor-default border-b-2 border-transparent px-0.5 text-[#aaa]\" title=\"Wkrótce\">Konwertuj</button>");
    out.push_str("<button data-cmd=\"dlg:about\" class=\"border-b-2 border-transparent px-0.5 text-[#555] hover:border-[#bbb]\" title=\"Podpisy cyfrowe i certyfikaty\">Podpis elektroniczny</button>");
    out.push_str("</div></div>");
    out
}

fn tbtn(icon_name: &str, label: Option<&str>, title: &str, cmd: &str, disabled: bool, active: bool, caret: bool) -> String {
    let cls = if disabled {
        "cursor-not-allowed text-[#b5b5b5]"
    } else if active {
        "bg-[#d6e6fb] text-[#0b4fa8]"
    } else {
        "text-[#333] hover:bg-[#ececec]"
    };
    format!(
        "<button data-cmd=\"{cmd}\" title=\"{t}\" aria-label=\"{t}\"{dis} class=\"flex h-8 items-center gap-1.5 rounded-md px-2 text-[12.5px] transition-colors {cls}\">{icon}{label}{caret}</button>",
        t = esc(title),
        dis = if disabled { " disabled" } else { "" },
        cls = cls,
        icon = icon(icon_name, 16),
        label = match label {
            Some(text) => format!("<span class=\"hidden whitespace-nowrap xl:inline\">{}</span>", esc(text)),
            None => String::new(),
        },
        caret = if caret { icon_c("ChevronDown", 12, "-ml-0.5 opacity-60") } else { String::new() }
    )
}

fn toolstrip(app: &App) -> String {
    let has_doc = app.has_doc();
    let sel = app.selected_pages().len();
    let organize = app.mode == Mode::Organize;
    let split = app.second.is_some();
    let mut out = String::from(
        "<div class=\"relative flex min-h-[46px] shrink-0 flex-wrap items-center gap-x-1 gap-y-1 border-b border-[#d4d4d4] bg-white px-3 py-1\">",
    );
    out.push_str("<div class=\"mr-2 flex rounded-lg bg-[#efefef] p-0.5\">");
    out.push_str(&format!(
        "<button data-cmd=\"mode:view\" class=\"flex h-7 items-center gap-1.5 whitespace-nowrap rounded-md px-3 text-[12.5px] font-semibold transition-colors {}\">{} Wyświetl</button>",
        if !organize { "bg-white text-[#1473e6] shadow-sm" } else { "text-[#555] hover:text-[#222]" },
        icon("BookOpen", 14)
    ));
    out.push_str(&format!(
        "<button data-cmd=\"mode:organize\" class=\"flex h-7 items-center gap-1.5 whitespace-nowrap rounded-md px-3 text-[12.5px] font-semibold transition-colors {}\">{} Organizuj strony</button>",
        if organize { "bg-white text-[#1473e6] shadow-sm" } else { "text-[#555] hover:text-[#222]" },
        icon("LayoutGrid", 14)
    ));
    out.push_str("</div>");

    out.push_str(&tbtn("FolderOpen", Some("Otwórz"), "Otwórz plik PDF", "open", false, false, false));
    out.push_str(&tbtn("Undo2", None, "Cofnij", "undo", app.undo.is_empty(), false, false));
    out.push_str(&tbtn("Redo2", None, "Ponów", "redo", app.redo.is_empty(), false, false));

    if organize && has_doc {
        out.push_str(sep());
        out.push_str(&tbtn("CheckSquare", None, "Zaznacz wszystkie strony (Ctrl+A)", "sel:all", false, false, false));
        out.push_str(&tbtn("RotateCcw", None, "Obróć w lewo", "rot:ccw", sel == 0, false, false));
        out.push_str(&tbtn("RotateCw", None, "Obróć w prawo", "rot:cw", sel == 0, false, false));
        out.push_str(&tbtn("Trash2", None, "Usuń zaznaczone strony (Delete)", "del", sel == 0, false, false));
        out.push_str(sep());
        out.push_str(&tbtn("Copy", Some("Duplikuj"), "Duplikuj zaznaczone strony", "dup", sel == 0, false, false));
        out.push_str(&tbtn("FilePlus2", Some("Pusta"), "Wstaw pustą stronę", "insert-blank", false, false, false));
        out.push_str(&tbtn("FileInput", Some("Z pliku"), "Wstaw strony z innego pliku PDF", "insert-file", false, false, false));
        out.push_str(&tbtn("Scissors", Some("Wyodrębnij"), "Wyodrębnij zaznaczone strony do nowego pliku", "extract", sel == 0, false, false));
        out.push_str(&tbtn("CopyPlus", Some("Kopiuj do"), "Skopiuj zaznaczone strony do innego pliku (oryginał zostaje bez zmian)", "copy", sel == 0, false, true));
    }

    out.push_str("<div class=\"ml-auto flex shrink-0 items-center gap-1\">");
    if organize {
        out.push_str(&tbtn("Columns2", Some("Dwa pliki"), "Podziel widok na dwa pliki obok siebie", "split", !has_doc, split, false));
        out.push_str(&format!(
            "<div class=\"mx-1 flex items-center gap-2 text-[#777]\" title=\"Rozmiar miniatur\">{}<input type=\"range\" min=\"110\" max=\"300\" step=\"2\" value=\"{}\" data-bind=\"thumb\" class=\"h-1 w-16 cursor-pointer accent-[#1473e6]\">{}</div>{}",
            icon("LayoutGrid", 12),
            app.thumb.round() as i64,
            icon("LayoutGrid", 17),
            sep()
        ));
    }
    out.push_str(&tbtn("MessageSquarePlus", Some("Komentarz"), "Dodaj komentarz", "tool:comment", !has_doc, app.comment_tool, true));
    out.push_str(&tbtn("PenTool", Some("Edytuj PDF"), "Edytuj tekst i obrazy w PDF", "tool:text", !has_doc, app.text_tool, true));
    out.push_str(&tbtn("Hash", Some("Nagłówek i stopka"), "Nagłówek i stopka (numeracja stron)", "dlg:hf", !has_doc, false, false));
    out.push_str(&tbtn("ListOrdered", Some("Numeracja"), "Numeracja stron – numer na każdej stronie", "dlg:numbering", !has_doc, false, false));
    out.push_str(&tbtn("Printer", Some("Drukuj"), "Drukuj (Ctrl+P)", "dlg:print", !has_doc, false, false));
    out.push_str(&format!(
        "<button data-cmd=\"save\"{dis} title=\"Zapisz (Ctrl+S)\" class=\"ml-1 flex h-8 items-center gap-1.5 rounded-full bg-[#1473e6] px-4 text-[12.5px] font-semibold text-white transition-colors hover:bg-[#0d66d0] disabled:cursor-not-allowed disabled:bg-[#b9cfe9]\">{} Zapisz</button></div>",
        icon("Save", 15),
        dis = if has_doc { "" } else { " disabled" }
    ));
    out.push_str(&format!(
        "<button data-cmd=\"more\" title=\"Więcej – dostosuj pasek narzędzi\" aria-label=\"Więcej\" class=\"ml-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[#0b57d0] text-white hover:bg-[#0a49ad]\">{}</button>",
        icon("MoreHorizontal", 16)
    ));
    if app.more_menu {
        out.push_str("<div class=\"fixed inset-0 z-[95]\" data-cmd=\"more\"></div>");
        out.push_str("<div class=\"absolute right-2 top-[44px] z-[96] w-[250px] rounded-lg border border-[#d0d0d0] bg-white py-1.5 shadow-[0_6px_24px_rgba(0,0,0,0.22)]\">");
        for (ic, label, cmd) in [
            ("Settings2", "Dostosuj pasek narzędzi", "more:customize"),
            ("RotateCcw", "Zresetuj pasek narzędzi", "more:reset"),
            ("EyeOff", "Ukryj pasek narzędzi (F8)", "more:hide"),
            ("PanelLeft", "Ukryj lewy pasek narzędzi (F7)", "more:left"),
        ] {
            out.push_str(&format!(
                "<button data-cmd=\"{cmd}\" class=\"flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-[13px] text-[#222] hover:bg-[#e8f0fb]\"><span class=\"text-[#444]\">{}</span><span class=\"flex-1\">{}</span></button>",
                icon(ic, 15),
                esc(label)
            ));
        }
        out.push_str("</div>");
    }
    out.push_str("</div>");
    out
}

fn all_tools_panel(app: &App) -> String {
    let has = app.has_doc();
    let tools: [(&str, &str, &str, bool); 12] = [
        ("FilePlus2", "Utwórz plik PDF", "dlg:newpdf", true),
        ("Combine", "Połącz pliki", "dlg:merge", true),
        ("Scissors", "Podziel dokument", "extract", has),
        ("Hash", "Nagłówek i stopka", "dlg:hf", has),
        ("Droplets", "Znak wodny", "dlg:wm", has),
        ("Printer", "Drukuj", "dlg:print", has),
        ("Lock", "Chroń hasłem", "dlg:secure", has),
        ("Search", "Znajdź tekst", "find:open", has),
        ("MessageSquare", "Dodaj komentarze", "tool:comment", has),
        ("PenTool", "Edytuj tekst", "tool:text", has),
        ("LayoutGrid", "Organizuj strony", "mode:organize", has),
        ("FileText", "Właściwości dokumentu", "dlg:props", has),
    ];
    let mut out = String::from(
        "<div class=\"absolute left-2 top-[110px] z-[90] flex max-h-[calc(100vh-140px)] w-[320px] flex-col rounded-lg border border-[#d0d0d0] bg-white shadow-[0_8px_28px_rgba(0,0,0,0.25)]\">\
         <div class=\"flex items-center justify-between px-4 py-3\"><b class=\"text-[14px] text-[#111]\">Wszystkie narzędzia</b>\
         <button data-cmd=\"tools\" class=\"rounded p-0.5 text-[#444] hover:bg-[#eee]\" aria-label=\"Zamknij panel\">",
    );
    out.push_str(&icon("X", 15));
    out.push_str("</button></div><div class=\"overflow-auto pb-2\">");
    for (ic, label, cmd, enabled) in tools {
        out.push_str(&format!(
            "<button data-cmd=\"{cmd}\"{} class=\"flex w-full items-center gap-3 px-5 py-[9px] text-left text-[13.5px] {}\">{}<span>{}</span></button>",
            if enabled { "" } else { " disabled" },
            if enabled { "text-[#222] hover:bg-[#f0f0f0]" } else { "cursor-default text-[#999]" },
            icon(ic, 18),
            esc(label)
        ));
    }
    out.push_str("</div></div>");
    out
}

fn home(app: &App) -> String {
    let mut out = String::from("<div class=\"flex min-h-0 flex-1 overflow-auto bg-[#ececec] p-4 sm:p-8\"><div class=\"m-auto w-full max-w-[860px]\">");
    if app.has_doc() {
        out.push_str(&format!(
            "<button data-cmd=\"home:back\" class=\"mb-4 flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-[12.5px] font-semibold text-[#1473e6] shadow-sm hover:bg-[#eaf2fe]\">{} Wróć do otwartego dokumentu</button>",
            icon("ArrowLeft", 14)
        ));
    }
    out.push_str(&format!(
        "<div class=\"mb-8 text-center\"><img src=\"icon.png\" alt=\"PdfForge\" class=\"mx-auto mb-4 h-16 w-16 rounded-2xl shadow-lg shadow-red-300/50\" draggable=\"false\">\
         <h1 class=\"text-[28px] font-bold tracking-tight text-[#1f1f1f]\">PdfForge – organizuj, edytuj i drukuj pliki PDF</h1>\
         <p class=\"mx-auto mt-2 max-w-[560px] text-[14px] leading-relaxed text-[#666]\">Otwórz kilka plików, przeciągaj strony między kartami, łącz i dziel dokumenty, dodawaj numerację, nagłówek i stopkę, podpisuj i drukuj — z podglądem na żywo. Pliki nie opuszczają Twojego komputera.</p></div>"
    ));

    if !app.recent.is_empty() {
        out.push_str("<div class=\"mb-4\"><div class=\"rounded-2xl border border-[#d6d6d6] bg-white p-4\">");
        out.push_str(&format!(
            "<div class=\"mb-2 flex items-center gap-2 text-[13px] font-semibold text-[#333]\">{} Ostatnio otwierane<span class=\"rounded-full bg-[#eef2f8] px-2 py-0.5 text-[11px] font-semibold text-[#58708f]\">{}</span>\
             <button data-cmd=\"recent:clear\" class=\"ml-auto flex items-center gap-1 rounded px-2 py-1 text-[11.5px] font-normal text-[#777] hover:bg-[#f2f2f2] hover:text-[#c0392b]\" title=\"Usuń z listy wszystkie pliki (same pliki zostają na dysku)\">{} Wyczyść listę</button></div>",
            icon_c("Clock", 15, "text-[#1473e6]"),
            app.recent.len(),
            icon("Trash2", 12)
        ));
        out.push_str("<div class=\"flex max-h-[min(44vh,360px)] flex-col gap-1 overflow-y-auto pr-1\">");
        for (i, (name, count)) in app.recent.iter().take(8).enumerate() {
            out.push_str(&format!(
                "<div class=\"group flex items-center gap-3 rounded-lg border border-transparent px-2 py-1.5 hover:border-[#c9dcf6] hover:bg-[#f4f8fe]\">\
                 <button data-cmd=\"recent-open:{i}\" class=\"flex min-w-0 flex-1 items-center gap-3 text-left\" title=\"{name}\">\
                 <span class=\"flex h-[46px] w-[36px] shrink-0 items-center justify-center overflow-hidden rounded-[3px] border border-[#dcdcdc] bg-[#f5f5f5]\">{ft}</span>\
                 <span class=\"min-w-0\"><span class=\"block truncate text-[13px] font-semibold text-[#222]\">{name}</span>\
                 <span class=\"block truncate text-[11.5px] text-[#777]\">{count} str.</span></span></button>\
                 <button data-cmd=\"recent-rm:{i}\" class=\"rounded p-1.5 text-[#999] opacity-0 hover:bg-[#fde8e6] hover:text-[#c0392b] group-hover:opacity-100\" title=\"Usuń z listy\">{x}</button></div>",
                name = esc(name),
                ft = icon_c("FileText", 16, "text-[#aaa]"),
                x = icon("X", 14)
            ));
        }
        out.push_str("</div></div></div>");
    }

    out.push_str("<div class=\"grid gap-4 md:grid-cols-[1fr_1.1fr]\">");
    out.push_str(&format!(
        "<button data-cmd=\"open\" oncontextmenu=\"return false\" class=\"group flex flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-[#bdbdbd] bg-white px-8 py-12 text-center transition-colors hover:border-[#1473e6] hover:bg-[#f4f8fe]\">\
         <span class=\"text-[#1473e6]\">{}</span><div class=\"text-[16px] font-semibold text-[#222]\">Otwórz plik PDF</div>\
         <div class=\"text-[12.5px] text-[#777]\">kliknij lub upuść pliki tutaj – także z telefonu, pendrive’a lub chmury</div>\
         <span data-cmd=\"dlg:url\" class=\"mt-1 rounded-full border border-[#1473e6] px-3 py-1 text-[12px] font-semibold text-[#1473e6] hover:bg-[#e8f0fb]\">Otwórz z adresu URL (OneDrive, Dysk Google…)</span></button>",
        icon("FolderOpen", 38)
    ));
    out.push_str("<div class=\"rounded-2xl border border-[#d6d6d6] bg-white p-5\">");
    out.push_str(&format!(
        "<div class=\"mb-3 flex items-center gap-2 text-[13px] font-semibold text-[#333]\">{} Wypróbuj na przykładowych plikach</div><div class=\"flex max-h-[min(52vh,420px)] flex-col gap-1.5 overflow-y-auto pr-1\">",
        icon_c("Sparkles", 15, "text-[#1473e6]")
    ));
    for sample in samples_info() {
        out.push_str(&format!(
            "<button data-cmd=\"sample:{}\" class=\"flex shrink-0 items-center gap-2.5 rounded-lg border border-[#e2e2e2] px-2.5 py-1.5 text-left transition-colors hover:border-[#1473e6] hover:bg-[#f4f8fe]\">\
             <span class=\"flex h-8 w-6 shrink-0 items-center justify-center rounded-[3px] shadow-sm\" style=\"background:{}\"><span class=\"h-4 w-3 rounded-[1px] bg-white/90\"></span></span>\
             <span class=\"min-w-0\"><span class=\"block text-[12.5px] font-semibold leading-tight text-[#222]\">{}</span><span class=\"block text-[11px] leading-tight text-[#777]\">{}</span></span></button>",
            sample.0, sample.3, esc(&sample.1), esc(&sample.2)
        ));
    }
    out.push_str("</div></div></div>");
    out.push_str("<div class=\"mt-8 grid gap-4 text-[12.5px] text-[#555] md:grid-cols-3\">");
    for (ic, title, desc) in [
        ("Layers", "Karty plików", "Każdy PDF ma własną kartę. Upuść strony na kartę, aby skopiować je do innego pliku – oryginał zostaje nienaruszony."),
        ("MoveRight", "Dwa pliki obok siebie", "Włącz „Dwa pliki” i przeciągaj strony między oknami. Ctrl/Alt kopiuje zamiast przenosić."),
        ("MousePointerSquareDashed", "Zaznaczanie stron", "Kliknij, Ctrl/Shift lub obrysuj prostokątem. Wiele stron przeciągniesz naraz."),
    ] {
        out.push_str(&format!(
            "<div class=\"flex gap-3 rounded-xl bg-white/60 p-4\"><span class=\"mt-0.5 text-[#1473e6]\">{}</span><span><b class=\"mb-0.5 block text-[13px] text-[#222]\">{}</b>{}</span></div>",
            icon(ic, 18),
            esc(title),
            esc(desc)
        ));
    }
    out.push_str("</div></div></div>");
    out
}

fn organize(app: &mut App) -> String {
    let mut out = String::new();
    let Some(doc) = app.active_doc() else { return home(app) };
    let doc_name = doc.name.clone();
    let page_count = doc.pages.len();
    let doc_id = doc.id.clone();
    let doc_hf = doc.hf.clone();
    let doc_state = doc.clone();
    let pages = doc.pages.clone();
    let sel = app.selection_of(&doc_id);
    let mut src_names: Vec<(String, usize)> = Vec::new();
    for p in &pages {
        if let Some(src) = &p.src {
            if let Some(entry) = src_names.iter_mut().find(|(id, _)| id == src) {
                entry.1 += 1;
            } else {
                src_names.push((src.clone(), 1));
            }
        }
    }
    out.push_str("<div class=\"flex min-h-0 flex-1\"><section class=\"relative flex min-w-0 flex-1 flex-col\">");
    out.push_str("<div class=\"flex h-10 shrink-0 items-center gap-3 border-b border-[#d4d4d4] bg-[#f6f6f6] px-4 text-[12.5px]\">");
    out.push_str(&format!("<span class=\"max-w-[320px] truncate font-semibold text-[#222]\">{}</span>", esc(&doc_name)));
    out.push_str(&format!(
        "<span class=\"text-[#777]\">{} {}{}</span>",
        page_count,
        plural_pages(page_count),
        if sel.is_empty() {
            String::new()
        } else {
            format!("<span class=\"ml-2 font-semibold text-[#1473e6]\">· zaznaczono {}</span>", sel.len())
        }
    ));
    if src_names.len() > 1 {
        out.push_str("<div class=\"ml-auto flex min-w-0 items-center gap-3 overflow-hidden text-[11.5px] text-[#666]\">");
        for (id, count) in src_names.iter() {
            let id = id.clone();
            let count = *count;
            let name = app
                .sources
                .iter()
                .find(|s| s.id == id)
                .map(|s| s.name.clone())
                .unwrap_or_default();
            out.push_str(&format!(
                "<span class=\"flex min-w-0 items-center gap-1.5\" title=\"{}\"><span class=\"h-[7px] w-[7px] shrink-0 rounded-full\" style=\"background:{}\"></span><span class=\"max-w-[140px] truncate\">{}</span><span class=\"text-[#999]\">({count})</span></span>",
                esc(&name),
                src_color(&id),
                esc(&name)
            ));
        }
        out.push_str("</div>");
    } else {
        out.push_str("<div class=\"ml-auto flex items-center gap-2 text-[11.5px] text-[#666]\">");
        out.push_str("<button data-cmd=\"thumb:smaller\" class=\"rounded px-1.5 py-0.5 hover:bg-[#e6e6e6]\" title=\"Mniejsze miniatury\">–</button>");
        out.push_str(&format!("<span class=\"tabular-nums\">{}px</span>", app.thumb.round() as i64));
        out.push_str("<button data-cmd=\"thumb:bigger\" class=\"rounded px-1.5 py-0.5 hover:bg-[#e6e6e6]\" title=\"Większe miniatury\">+</button>");
        out.push_str("</div>");
    }
    out.push_str("</div>");

    // grid
    out.push_str(&format!(
        "<div data-scroll=\"organize\" data-grid-doc=\"{doc_id}\" class=\"pc-scroll flex min-h-0 flex-1 flex-wrap content-start gap-x-3 gap-y-5 overflow-y-auto bg-[#ececec] px-6 py-5\">"
    ));
    let thumb = app.thumb;
    let frame_h = (thumb * 1.32).round();
    let multi_src = src_names.len() > 1;
    for (idx, page) in pages.iter().enumerate() {
        let selected = sel.contains(&page.id);
        let (vw, vh) = page_dims(page);
        let scale = ((thumb - 22.0) / vw).min((frame_h - 22.0) / vh);
        let dw = vw * scale;
        let svg_key = app.page_svg_key(page).unwrap_or_default();
        out.push_str(&format!(
            "<div data-card data-page=\"{}\" data-cmd=\"select:{idx}\" draggable=\"true\" data-drag-page=\"{}\" data-sel=\"{}\" class=\"group relative flex select-none flex-col items-center transition-opacity\" style=\"width:{}px\" title=\"Strona {}\">",
            idx, page.id, if selected { 1 } else { 0 }, thumb, idx + 1
        ));
        out.push_str(&format!(
            "<div class=\"relative flex items-center justify-center rounded-lg transition-colors {}\" style=\"width:{thumb}px;height:{frame_h}px\">",
            if selected { "bg-[#d6e6fb] ring-2 ring-[#1473e6]" } else { "hover:bg-black/[0.045]" }
        ));
        out.push_str(&format!(
            "<div class=\"overflow-hidden {}\" style=\"width:{:.1}px;height:{:.1}px;transform:rotate({}deg)\">",
            if selected { "shadow-[0_2px_8px_rgba(20,115,230,0.35)]" } else { "shadow-[0_1px_4px_rgba(0,0,0,0.28)]" },
            dw,
            dw * page.h / page.w.max(0.001),
            page.rotation
        ));
        if svg_key.is_empty() {
            out.push_str("<div class=\"flex h-full w-full items-center justify-center bg-white text-[11px] text-[#999]\">Pusta strona</div>");
        } else {
            let _ = app.svg_for(page.src.as_deref().unwrap_or(""), page.index);
            out.push_str(&format!("<img data-svg=\"{}\" alt=\"Strona {}\" class=\"h-full w-full object-fill\" style=\"transform:rotate(-{}deg)\" />", svg_key, idx + 1, page.rotation));
        }
        out.push_str("</div>");
        // hover quick actions
        out.push_str("<div class=\"absolute bottom-2 left-1/2 flex -translate-x-1/2 gap-0.5 rounded-md bg-white/95 p-0.5 opacity-0 shadow-[0_1px_6px_rgba(0,0,0,0.3)] transition-opacity group-hover:opacity-100\">");
        for (ic, title, cmd) in [
            ("RotateCcw", "Obróć w lewo", format!("page-rot:{}:-90", idx)),
            ("RotateCw", "Obróć w prawo", format!("page-rot:{}:90", idx)),
            ("Copy", "Duplikuj", format!("page-dup:{}", idx)),
            ("Trash2", "Usuń", format!("page-del:{}", idx)),
        ] {
            out.push_str(&format!(
                "<button data-cmd=\"{cmd}\" title=\"{title}\" class=\"flex h-6 w-6 items-center justify-center rounded text-[#444] hover:bg-[#e3eefc] hover:text-[#1473e6]\">{}</button>",
                icon(ic, 14)
            ));
        }
        out.push_str("</div></div>");
        let card_scale = dw / page.w.max(0.001);
        let card_scale = dw / page.w.max(0.001);
        out.push_str(&format!(
            "<div class=\"pointer-events-none absolute left-0 top-0 overflow-hidden\" style=\"width:{:.1}px;height:{:.1}px\">{}{}</div>",
            dw,
            dw * page.h / page.w.max(0.001),
            wm_overlay(&doc_state, idx, Some(card_scale)),
            hf_overlay(&doc_state, idx, Some(card_scale))
        ));
        out.push_str("<div class=\"mt-1.5 flex items-center gap-1.5\">");
        if multi_src {
            out.push_str(&format!(
                "<span class=\"h-[7px] w-[7px] rounded-full\" style=\"background:{}\"></span>",
                src_color(page.src.as_deref().unwrap_or(""))
            ));
        }
        out.push_str(&format!(
            "<span class=\"flex h-[22px] min-w-[26px] items-center justify-center rounded-full px-2 text-[12px] font-semibold tabular-nums {}\">{}</span>",
            if selected { "bg-[#1473e6] text-white" } else { "text-[#505050]" },
            idx + 1
        ));
        out.push_str("</div></div>");
        let _ = &doc_hf;
    }
    // drop area to append pages
    out.push_str("<div data-dropzone=\"end\" class=\"flex min-h-[120px] flex-1 items-center justify-center rounded-xl border-2 border-dashed border-[#c9c9c9] text-[12px] text-[#888]\">Upuść tutaj, aby dodać strony na koniec</div>");
    out.push_str("</div>");
    out.push_str("</section></div>");
    out
}

fn src_color(id: &str) -> String {
    const PALETTE: [&str; 8] = ["#1473e6", "#2d9d78", "#d9480f", "#8a3ffc", "#c2185b", "#b58900", "#00838f", "#5c6bc0"];
    if id.is_empty() {
        return "#9a9a9a".to_string();
    }
    let mut h: u32 = 0;
    for b in id.bytes() {
        h = h.wrapping_mul(31).wrapping_add(b as u32);
    }
    PALETTE[(h as usize) % PALETTE.len()].to_string()
}

fn left_toolbar(app: &App) -> String {
    let has_doc = app.has_doc();
    let mut out = String::from(
        "<div style=\"width:52px\" aria-label=\"Lewy pasek narzędzi\" role=\"toolbar\" class=\"flex shrink-0 flex-col items-center overflow-y-auto border-r border-[#d6d6d6] bg-[#efefef] py-2\">",
    );
    out.push_str("<div class=\"flex flex-col items-center rounded-xl border border-[#d2d2d2] bg-white px-[3px] pb-1.5 pt-1 shadow-[0_2px_8px_rgba(0,0,0,0.14)]\">");
    out.push_str("<div class=\"mb-1 h-[3px] w-6 rounded-full bg-[#c3c3c3]\" aria-hidden=\"true\"></div>");
    let items: [(&str, &str, &str, &str, bool); 14] = [
        ("MousePointer2", "tool:select", "Zaznacz", "Wskaźnik (zaznaczanie tekstu i obiektów)", !app.text_tool && !app.comment_tool),
        ("Hand", "tool:hand", "Rączka", "Przesuwanie widoku", false),
        ("ZoomIn", "tool:zoomtool", "Lupa", "Powiększ widok", false),
        ("Zap", "tool:dynzoom", "Dopasuj", "Dopasuj stronę do okna", false),
        ("Search", "tool:loupe", "Lupa punktowa", "Powiększ fragment strony", false),
        ("Copy", "tool:snapshot", "Zrzut strony", "Zapisz obraz strony", false),
        ("", "", "", "", false),
        ("MessageSquare", "tool:comment", "Komentarz", "Dodawaj komentarze", app.comment_tool),
        ("Highlighter", "tool:draw", "Rysuj", "Zaznaczanie i rysowanie", false),
        ("PenTool", "tool:text", "Edytuj tekst", "Dodaj / edytuj tekst", app.text_tool),
        ("FileSignature", "dlg:about", "Podpis", "Podpis elektroniczny", false),
        ("", "", "", "", false),
        ("Save", "save", "Zapisz", "Zapisz PDF", false),
        ("Printer", "dlg:print", "Drukuj", "Drukuj", false),
    ];
    for (ic, cmd, label, tip, active) in items {
        if ic.is_empty() {
            out.push_str("<div class=\"my-1 h-px w-6 bg-[#dcdcdc]\"></div>");
            continue;
        }
        let (cls, icon_cls) = if !has_doc {
            ("cursor-not-allowed text-[#b9b9b9]", "")
        } else if active {
            ("bg-[#0b57d0] text-white", "")
        } else {
            ("text-[#2b2b2b] hover:bg-[#e8e8e8]", "")
        };
        out.push_str(&format!(
            "<button data-cmd=\"{cmd}\" title=\"{tip}\" aria-label=\"{label}\"{} style=\"width:34px;height:34px\" class=\"flex items-center justify-center rounded-md transition-colors {cls}\">{}{}</button>",
            if has_doc { "" } else { " disabled" },
            icon(ic, 17),
            icon_cls
        ));
    }
    out.push_str(&format!(
        "<button data-cmd=\"more\" title=\"Więcej – dostosuj pasek narzędzi\" aria-label=\"Więcej\" class=\"mt-1.5 flex h-8 w-8 items-center justify-center rounded-md bg-[#0b57d0] text-white hover:bg-[#0a49ad]\">{}</button>",
        icon("MoreHorizontal", 16)
    ));
    out.push_str("</div></div>");
    out
}

fn viewer(app: &mut App) -> String {
    let mut out = String::new();
    let page_index = app.page;
    let Some(doc) = app.active_doc() else { return home(app) };
    let doc_state = doc.clone();
    let pages = doc.pages.clone();
    let page_count = pages.len();
    let Some(page) = pages.get(page_index).cloned() else {
        return home(app);
    };
    let doc_id = doc.id.clone();
    let hf = doc.hf.clone();
    let zoom = app.zoom;
    let (vw, vh) = page_dims(&page);
    let page_w = (vw * zoom).clamp(80.0, 8000.0);
    let page_h = page_w * vh / vw.max(0.001);
    let svg_key = app.page_svg_key(&page).unwrap_or_default();
    let find_hits: Vec<(usize, usize)> = app.find_hits.clone();

    out.push_str("<div class=\"flex min-h-0 flex-1\">");
    out.push_str(&left_toolbar(app));
    // thumbnail rail
    out.push_str("<div class=\"pc-scroll flex w-[132px] shrink-0 flex-col gap-2 overflow-y-auto border-r border-[#d0d0d0] bg-[#f7f7f7] px-2 py-3\" data-scroll=\"rail\">");
    for (idx, p) in pages.iter().enumerate() {
        let (pw, ph) = page_dims(p);
        let tw = 108.0;
        let th = tw * ph / pw.max(0.001);
        let key = app.page_svg_key(p).unwrap_or_default();
        if !key.is_empty() {
            let _ = app.svg_for(p.src.as_deref().unwrap_or(""), p.index);
        }
        out.push_str(&format!(
            "<div class=\"flex flex-col items-center gap-1\">\
             <button data-cmd=\"goto:{idx}\" class=\"overflow-hidden rounded border {} bg-white shadow-sm\" style=\"width:{}px;height:{:.0}px\" title=\"Strona {}\">{}</button>\
             <span class=\"text-[11px] tabular-nums {}\">{}</span></div>",
            if idx == page_index { "border-[#1473e6] ring-2 ring-[#1473e6]/40" } else { "border-[#d5d5d5]" },
            tw,
            th,
            idx + 1,
            if key.is_empty() {
                String::new()
            } else {
                format!("<img data-svg=\"{key}\" alt=\"{}\" class=\"h-full w-full object-fill\"/>", idx + 1)
            },
            if idx == page_index { "font-semibold text-[#1473e6]" } else { "text-[#666]" },
            idx + 1
        ));
    }
    out.push_str("</div>");

    out.push_str("<div class=\"flex min-w-0 flex-1 flex-col\">");
    // viewer toolbar
    out.push_str("<div class=\"flex h-[40px] shrink-0 items-center gap-2 border-b border-[#d4d4d4] bg-white px-3 text-[12.5px]\">");
    out.push_str(&format!(
        "<button data-cmd=\"goto:prev\"{} class=\"flex h-7 w-7 items-center justify-center rounded text-[#333] hover:bg-[#ececec]\">{}</button>",
        if page_index == 0 { " disabled" } else { "" },
        icon("ChevronLeft", 16)
    ));
    out.push_str(&format!(
        "<span class=\"tabular-nums text-[#333]\">Strona <b>{}</b> z {}</span>",
        page_index + 1,
        page_count
    ));
    out.push_str(&format!(
        "<button data-cmd=\"goto:next\"{} class=\"flex h-7 w-7 items-center justify-center rounded text-[#333] hover:bg-[#ececec]\">{}</button>",
        if page_index + 1 >= page_count { " disabled" } else { "" },
        icon("ChevronRight", 16)
    ));
    out.push_str("<div class=\"mx-1 h-5 w-px bg-[#d8d8d8]\"></div>");
    out.push_str(&btn("ZoomOut", None, "Pomniejsz", "zoom:out", false, false, false));
    out.push_str(&format!("<span class=\"px-1 tabular-nums text-[#555]\">{}%</span>", (zoom * 100.0).round() as i64));
    out.push_str(&btn("ZoomIn", None, "Powiększ", "zoom:in", false, false, false));
    out.push_str(&btn("Maximize", Some("Dopasuj"), "Dopasuj do okna", "zoom:fit", false, false, false));
    out.push_str(&btn("Scan", Some("100%"), "Rzeczywisty rozmiar", "zoom:100", false, false, false));
    out.push_str("<div class=\"mx-1 h-5 w-px bg-[#d8d8d8]\"></div>");
    out.push_str(&btn("PenTool", Some("Tekst"), "Dodaj / edytuj tekst", "tool:text", false, app.text_tool, false));
    out.push_str(&btn("MessageSquare", Some("Komentarze"), "Dodawaj komentarze", "tool:comment", false, app.comment_tool, false));
    out.push_str(&btn("Search", Some("Znajdź"), "Znajdź tekst", "find:open", false, app.find_open, false));
    out.push_str(&btn("Hash", Some("Nagłówek"), "Nagłówek i stopka", "dlg:hf", false, false, false));
    out.push_str(&btn("Printer", Some("Drukuj"), "Drukuj", "dlg:print", false, false, false));
    if !find_hits.is_empty() {
        out.push_str(&format!(
            "<span class=\"ml-auto rounded-full bg-[#e8f0fb] px-2.5 py-1 text-[11.5px] font-semibold text-[#0b4fa8]\">{} trafień</span>",
            find_hits.len()
        ));
    }
    out.push_str("</div>");

    // find bar
    if app.find_open {
        out.push_str("<div class=\"flex h-[40px] shrink-0 items-center gap-2 border-b border-[#e0e0e0] bg-[#fbfbfb] px-3 text-[12.5px]\">");
        out.push_str(&icon_c("Search", 15, "text-[#666]"));
        out.push_str(&format!(
            "<input type=\"text\" data-bind=\"find:query\" data-focus=\"find:query\" value=\"{}\" placeholder=\"Szukaj w dokumencie…\" class=\"h-7 w-[260px] rounded border border-[#c9c9c9] px-2 text-[12.5px] outline-none focus:border-[#1473e6]\" />",
            esc(&app.find_query)
        ));
        out.push_str(&format!(
            "<span class=\"text-[11.5px] text-[#666]\">{}</span>",
            if app.find_hits.is_empty() {
                if app.find_query.trim().is_empty() { String::new() } else { "brak trafień".into() }
            } else {
                format!("{} / {}", app.find_index + 1, app.find_hits.len())
            }
        ));
        out.push_str(&format!("<button data-cmd=\"find:prev\" class=\"rounded px-2 py-1 hover:bg-[#ececec]\">{}</button>", icon("ChevronUp", 14)));
        out.push_str(&format!("<button data-cmd=\"find:next\" class=\"rounded px-2 py-1 hover:bg-[#ececec]\">{}</button>", icon("ChevronDown", 14)));
        out.push_str("<button data-cmd=\"find:close\" class=\"ml-auto rounded px-2 py-1 text-[#666] hover:bg-[#ececec]\">Zamknij</button>");
        out.push_str("</div>");
    }

    // annotate bar
    if app.comment_tool {
        out.push_str("<div class=\"flex h-[42px] shrink-0 items-center gap-2 border-b border-[#e0e0e0] bg-[#fffdf5] px-3 text-[12px]\">");
        out.push_str("<span class=\"font-semibold text-[#8a6d00]\">Komentarze:</span>");
        for kind in [AnnotKind::Highlight, AnnotKind::Underline, AnnotKind::Strike, AnnotKind::Rect, AnnotKind::Ellipse, AnnotKind::Note] {
            let active = app.annot_active && app.annot_tool == kind;
            out.push_str(&format!(
                "<button data-cmd=\"annot:{}\" class=\"rounded-md border px-2 py-1 {} \">{}</button>",
                kind.id(),
                if active { "border-[#d9a400] bg-[#ffeaa0] font-semibold text-[#6b5200]" } else { "border-[#e2d9b0] bg-white text-[#5a4b1c] hover:bg-[#fff5cf]" },
                kind.label()
            ));
        }
        out.push_str("<span class=\"ml-2 text-[11.5px] text-[#8a7b48]\">przeciągnij po stronie, aby dodać</span>");
        out.push_str(&format!(
            "<input type=\"color\" data-bind=\"annot:color\" value=\"{}\" class=\"ml-auto h-7 w-10 cursor-pointer rounded border border-[#d8d8d8] bg-white\" title=\"Kolor\" />",
            esc(&app.annot_color)
        ));
        out.push_str(&format!(
            "<button data-cmd=\"sidebar\" class=\"rounded-md border px-2 py-1 {}\">Panel komentarzy</button>",
            if app.sidebar { "border-[#1473e6] bg-[#e8f0fb] text-[#0b4fa8]" } else { "border-[#d8d8d8] bg-white text-[#444]" }
        ));
        out.push_str("</div>");
    }

    // page surface
    out.push_str("<div class=\"pc-scroll relative flex min-h-0 flex-1 justify-center overflow-auto bg-[#8f8f8f] px-6 py-6\" data-scroll=\"viewer\">");
    out.push_str(&format!(
        "<div data-surface=\"1\" class=\"relative shrink-0 bg-white shadow-[0_2px_14px_rgba(0,0,0,0.45)]\" style=\"width:{page_w:.1}px;height:{page_h:.1}px\">"
    ));
    if svg_key.is_empty() {
        out.push_str("<div class=\"flex h-full w-full items-center justify-center text-[13px] text-[#999]\">Pusta strona</div>");
    } else {
        out.push_str(&format!(
            "<img data-svg=\"{svg_key}\" alt=\"Strona {}\" class=\"pointer-events-none absolute inset-0 h-full w-full object-fill\" />",
            page_index + 1
        ));
    }
    out.push_str(&wm_overlay(&doc_state, page_index, Some(zoom)));
    out.push_str(&hf_overlay(&doc_state, page_index, Some(zoom)));
    // text boxes
    for text in &page.texts {
        let style = pdfcore::build::resolve_style(text);
        let left = text.x / vw * 100.0;
        let top = text.y / vh * 100.0;
        out.push_str(&format!(
            "<div data-cmd=\"text-select:{}\" class=\"absolute cursor-text whitespace-pre-wrap border border-dashed border-[#1473e6]/60 bg-[#1473e6]/5 px-0.5\" style=\"left:{left:.3}%;top:{top:.3}%;font-size:{:.2}pt;color:{};font-family:{};font-weight:{}{}\">{}</div>",
            text.id,
            style.size,
            esc(&text.color),
            text.font.css_stack(),
            if text.bold { 700 } else { 400 },
            if style.italic { ";font-style:italic" } else { "" },
            esc(&text.text)
        ));
    }
    // annotations
    for annot in &page.annots {
        let left = annot.x / vw * 100.0;
        let top = annot.y / vh * 100.0;
        let width = annot.w / vw * 100.0;
        let height = annot.h / vh * 100.0;
        let selected = app.selected_annot.as_deref() == Some(annot.id.as_str());
        let border = if selected { "outline outline-2 outline-[#1473e6]" } else { "" };
        match annot.kind {
            AnnotKind::Highlight => out.push_str(&format!(
                "<div data-cmd=\"annot-select:{}\" class=\"absolute cursor-pointer mix-blend-multiply {border}\" style=\"left:{left:.3}%;top:{top:.3}%;width:{width:.3}%;height:{height:.3}%;background:{};opacity:0.35\"></div>",
                annot.id,
                esc(&annot.color)
            )),
            AnnotKind::Underline | AnnotKind::Strike => out.push_str(&format!(
                "<div data-cmd=\"annot-select:{}\" class=\"absolute cursor-pointer {border}\" style=\"left:{left:.3}%;top:{:.3}%;width:{width:.3}%;height:2px;background:{}\"></div>",
                annot.id,
                if annot.kind == AnnotKind::Underline { top + height } else { top + height * 0.55 },
                esc(&annot.color)
            )),
            AnnotKind::Rect => out.push_str(&format!(
                "<div data-cmd=\"annot-select:{}\" class=\"absolute cursor-pointer {border}\" style=\"left:{left:.3}%;top:{top:.3}%;width:{width:.3}%;height:{height:.3}%;border:2px solid {}\"></div>",
                annot.id,
                esc(&annot.color)
            )),
            AnnotKind::Ellipse => out.push_str(&format!(
                "<div data-cmd=\"annot-select:{}\" class=\"absolute cursor-pointer rounded-[50%] {border}\" style=\"left:{left:.3}%;top:{top:.3}%;width:{width:.3}%;height:{height:.3}%;border:2px solid {}\"></div>",
                annot.id,
                esc(&annot.color)
            )),
            _ => out.push_str(&format!(
                "<div data-cmd=\"annot-select:{}\" title=\"{}\" class=\"absolute flex h-5 w-5 cursor-pointer items-center justify-center rounded-full border border-[#c9a227] bg-[#ffe066] text-[10px] font-bold text-[#6b5200] shadow {border}\" style=\"left:{left:.3}%;top:{top:.3}%\">!</div>",
                annot.id,
                esc(&annot.text)
            )),
        }
    }
    // find hit markers
    if app.find_open {
        let pieces = app.page_pieces(page_index);
        for (idx, hit) in find_hits.iter().enumerate() {
            if hit.0 != page_index {
                continue;
            }
            if let Some(piece) = pieces.get(hit.1) {
                out.push_str(&format!(
                    "<div class=\"pointer-events-none absolute rounded-sm bg-[#ffe066]/70 outline outline-1 outline-[#e0a800]\" style=\"left:{:.3}%;top:{:.3}%;width:{:.3}%;height:{:.3}%\"></div>",
                    piece.x / vw * 100.0,
                    piece.y / vh * 100.0,
                    piece.w / vw * 100.0,
                    (piece.h / vh * 100.0).max(0.8)
                ));
                let _ = (idx, hit);
            }
        }
    }
    out.push_str("</div></div></div>");

    // comments / edit sidebar
    if app.sidebar || app.text_tool {
        out.push_str(&comments_panel(app, &page, &doc_id));
    }
    out.push_str("</div>");
    let _ = hf;
    out
}

fn comments_panel(app: &mut App, page: &PageItem, _doc_id: &str) -> String {
    let mut out = String::new();
    out.push_str("<aside class=\"flex w-[300px] shrink-0 flex-col border-l border-[#d0d0d0] bg-white\">");
    out.push_str("<div class=\"flex h-10 items-center justify-between border-b border-[#e2e2e2] px-3 text-[12.5px] font-semibold text-[#222]\">");
    out.push_str(&format!("Komentarze ({})", page.annots.len()));
    out.push_str(&format!(
        "<button data-cmd=\"sidebar\" class=\"rounded p-0.5 text-[#666] hover:bg-[#eee]\" title=\"Zamknij panel\">{}</button>",
        icon("X", 14)
    ));
    out.push_str("</div>");
    out.push_str("<div class=\"pc-scroll flex-1 overflow-y-auto p-2\" data-scroll=\"comments\">");
    if page.annots.is_empty() {
        out.push_str("<div class=\"p-3 text-[12px] text-[#888]\">Brak komentarzy na tej stronie. Wybierz narzędzie i przeciągnij po stronie, aby dodać pierwszy.</div>");
    }
    for annot in &page.annots {
        let selected = app.selected_annot.as_deref() == Some(annot.id.as_str());
        out.push_str(&format!(
            "<div data-cmd=\"annot-select:{}\" class=\"mb-2 cursor-pointer rounded-lg border {} p-2 text-[12px]\">\
             <div class=\"mb-1 flex items-center gap-1.5\"><span class=\"h-2.5 w-2.5 rounded-full\" style=\"background:{}\"></span><b>{}</b><span class=\"ml-auto text-[10.5px] text-[#888]\">{}</span></div>",
            annot.id,
            if selected { "border-[#1473e6] bg-[#f4f8fe]" } else { "border-[#e2e2e2] hover:bg-[#fafafa]" },
            esc(&annot.color),
            annot.kind.label(),
            annot.author
        ));
        out.push_str(&format!(
            "<textarea data-bind=\"annot:text:{}\" data-focus=\"annot:text:{}\" rows=\"2\" placeholder=\"Dodaj komentarz…\" class=\"mb-1 w-full resize-none rounded border border-[#dcdcdc] px-1.5 py-1 text-[12px] outline-none focus:border-[#1473e6]\">{}</textarea>",
            annot.id,
            annot.id,
            esc(&annot.text)
        ));
        out.push_str(&format!(
            "<div class=\"flex justify-end\"><button data-cmd=\"annot-del:{}\" class=\"rounded px-1.5 py-0.5 text-[11px] text-[#d7373f] hover:bg-[#fdecec]\">Usuń</button></div></div>",
            annot.id
        ));
    }
    out.push_str("</div>");
    // text editing panel
    if app.text_tool {
        let texts = page.texts.clone();
        out.push_str("<div class=\"border-t border-[#d0d0d0] p-2\"><div class=\"mb-1 text-[12px] font-semibold text-[#222]\">Tekst na stronie</div>");
        if texts.is_empty() {
            out.push_str("<div class=\"text-[11.5px] text-[#888]\">Kliknij na stronie, aby dodać pole tekstowe.</div>");
        }
        for text in texts.iter().take(6) {
            out.push_str("<div class=\"mb-2 rounded border border-[#e2e2e2] p-2\">");
            out.push_str(&format!(
                "<textarea data-bind=\"text:text:{}\" data-focus=\"text:text:{}\" rows=\"2\" class=\"mb-1 w-full resize-none rounded border border-[#dcdcdc] px-1.5 py-1 text-[12px] outline-none focus:border-[#1473e6]\">{}</textarea>",
                text.id,
                text.id,
                esc(&text.text)
            ));
            out.push_str("<div class=\"flex flex-wrap items-center gap-1.5 text-[11px] text-[#555]\">");
            out.push_str(&format!(
                "<select data-bind=\"text:font:{}\" class=\"h-6 rounded border border-[#dcdcdc] px-1 text-[11px]\">",
                text.id
            ));
            for font in [pdfcore::fonts::FontId::Arial, pdfcore::fonts::FontId::Times, pdfcore::fonts::FontId::Courier, pdfcore::fonts::FontId::Noto] {
                out.push_str(&format!(
                    "<option value=\"{}\"{}>{}</option>",
                    font.id(),
                    if font == text.font { " selected" } else { "" },
                    pdfcore::stamp::font_label(font)
                ));
            }
            out.push_str("</select>");
            out.push_str(&format!(
                "<input type=\"number\" data-bind=\"text:size:{}\" value=\"{}\" min=\"4\" max=\"200\" step=\"1\" class=\"h-6 w-14 rounded border border-[#dcdcdc] px-1 text-[11px]\" title=\"Rozmiar\"/>",
                text.id,
                trim_num(text.size)
            ));
            out.push_str(&format!(
                "<input type=\"color\" data-bind=\"text:color:{}\" value=\"{}\" class=\"h-6 w-8 cursor-pointer rounded border border-[#dcdcdc] bg-white\" title=\"Kolor\"/>",
                text.id,
                esc(&text.color)
            ));
            out.push_str(&format!(
                "<button data-cmd=\"text:bold:{}\" class=\"h-6 rounded border px-1.5 {}\">B</button>",
                text.id,
                if text.bold { "border-[#1473e6] bg-[#e8f0fb] font-bold text-[#0b4fa8]" } else { "border-[#dcdcdc] bg-white" }
            ));
            out.push_str(&format!(
                "<button data-cmd=\"text:italic:{}\" class=\"h-6 rounded border px-1.5 italic {}\">I</button>",
                text.id,
                if text.italic { "border-[#1473e6] bg-[#e8f0fb] font-bold text-[#0b4fa8]" } else { "border-[#dcdcdc] bg-white" }
            ));
            out.push_str(&format!(
                "<button data-cmd=\"text:underline:{}\" class=\"h-6 rounded border px-1.5 underline {}\">U</button>",
                text.id,
                if text.underline { "border-[#1473e6] bg-[#e8f0fb] font-bold text-[#0b4fa8]" } else { "border-[#dcdcdc] bg-white" }
            ));
            out.push_str(&format!(
                "<button data-cmd=\"text:del:{}\" class=\"ml-auto h-6 rounded px-1.5 text-[#d7373f] hover:bg-[#fdecec]\">Usuń</button>",
                text.id
            ));
            out.push_str("</div></div>");
        }
        out.push_str("</div>");
    }
    out.push_str("</aside>");
    out
}

/// Znak wodny naniesiony na podgląd strony (`wm_applies` + rysowanie jak w `build.rs`).
fn wm_overlay(doc: &crate::model::DocState, pos: usize, scale: Option<f64>) -> String {
    let Some(wm) = &doc.wm else { return String::new() };
    if !wm.enabled || wm.text.trim().is_empty() {
        return String::new();
    }
    let total = doc.pages.len();
    let page = pos + 1;
    let from = if wm.range_from > 0 { wm.range_from } else { 1 };
    let to = if wm.range_to > 0 { wm.range_to.min(total) } else { total };
    if page < from || page > to {
        return String::new();
    }
    let size = match scale {
        Some(k) => format!("{:.1}px", wm.size * k),
        None => format!("{:.1}pt", wm.size),
    };
    let style = if wm.italic { "italic" } else { "normal" };
    let weight = if wm.bold { "700" } else { "400" };
    format!(
        "<div style=\"position:absolute;inset:0;display:flex;align-items:center;justify-content:center;pointer-events:none;overflow:hidden\"><span style=\"font-family:Arial,Helvetica,sans-serif;font-size:{size};color:{color};opacity:{op};font-style:{style};font-weight:{weight};transform:rotate({angle}deg);white-space:pre\">{text}</span></div>",
        color = esc(&wm.color),
        op = wm.opacity.clamp(0.02, 1.0),
        angle = -wm.angle,
        text = esc(&wm.text)
    )
}

/// Nagłówek, stopka i numeracja naniesione na podgląd strony – `stamps_for` z `pdfcore`.
/// `scale` = piksele na punkt (podgląd), `None` = jednostki druku (pt/mm).
fn hf_overlay(doc: &crate::model::DocState, pos: usize, scale: Option<f64>) -> String {
    use pdfcore::spec::{Align, Zone};
    let spec = doc.to_spec();
    let stamps = pdfcore::stamp::stamps_for(&doc.hf, &spec, pos, crate::clock());
    if stamps.is_empty() {
        return String::new();
    }
    const CM: f64 = 28.346_456_7;
    let px = |pt: f64| match scale {
        Some(k) => format!("{:.1}px", pt * k),
        None => format!("{pt:.1}pt"),
    };
    let span = |v: f64| match scale {
        Some(k) => format!("{:.1}px", v * k),
        None => format!("{:.1}mm", v / CM * 10.0),
    };
    let mut out = String::new();
    for item in stamps {
        let size = item.size.unwrap_or(doc.hf.size);
        let color = item.color.clone().unwrap_or_else(|| doc.hf.color.clone());
        let margin_v = item.margin_v.unwrap_or(match item.zone {
            Zone::Header => doc.hf.margin_top,
            Zone::Footer => doc.hf.margin_bottom,
        });
        let margin_h = item.margin_h.unwrap_or(doc.hf.margin_left);
        let italic = if item.bold.unwrap_or(doc.hf.bold) { "font-weight:700;" } else { "" };
        let underline = if item.underline.unwrap_or(doc.hf.underline) { "text-decoration:underline;" } else { "" };
        let opacity = item.opacity.unwrap_or(doc.hf.opacity);
        let edge = match item.zone {
            Zone::Header => format!("top:{}", span(margin_v * CM * 0.35)),
            Zone::Footer => format!("bottom:{}", span(margin_v * CM * 0.35)),
        };
        let align = match item.align {
            Align::Left => "left",
            Align::Center => "center",
            Align::Right => "right",
        };
        out.push_str(&format!(
            "<div style=\"position:absolute;left:0;right:0;{edge};text-align:{align};padding-left:{padl};padding-right:{padr};pointer-events:none\"><span style=\"font-family:Arial,Helvetica,sans-serif;font-size:{fs};color:{color};{italic}{underline}opacity:{opacity:.2};white-space:pre\">{text}</span></div>",
            padl = span(margin_h * CM * 0.35),
            padr = span(margin_h * CM * 0.35),
            fs = px(size),
            text = esc(&item.text)
        ));
    }
    out
}

/// Paleta poleceń (Ctrl+K) – `CommandPalette.tsx`: szukanie po nazwie i skrócie.
fn palette(app: &App) -> String {
    let q = app.palette_q.trim().to_lowercase();
    let mut hits: Vec<(&'static str, &'static str, &'static str)> = Vec::new();
    for (menu, items) in menus(app) {
        for it in items {
            if it.header || it.disabled || it.cmd == "dlg:noop" {
                continue;
            }
            let hay = format!("{} {} {}", menu, it.label, it.hint).to_lowercase();
            if q.is_empty() || hay.contains(&q) {
                hits.push((it.label, it.hint, it.cmd));
            }
            if hits.len() >= 60 {
                break;
            }
        }
    }
    let mut out = String::from("<div class=\"fixed inset-0 z-[110] flex items-start justify-center bg-black/30 p-4 pt-[12vh]\" data-cmd=\"palette\">");
    out.push_str("<div class=\"w-full max-w-[620px] overflow-hidden rounded-xl border border-[#cfcfcf] bg-white shadow-2xl\">");
    out.push_str(&format!(
        "<div class=\"flex items-center gap-2 border-b border-[#e6e6e6] px-3 py-2\">{}<input type=\"text\" data-bind=\"palette:q\" data-focus=\"palette:q\" value=\"{}\" placeholder=\"Wpisz nazwę polecenia… (np. numeracja, drukuj, znak wodny)\" class=\"h-8 flex-1 border-0 px-1 text-[13.5px] outline-none\" /></div>",
        icon_c("Search", 16, "text-[#888]"),
        esc(&app.palette_q)
    ));
    out.push_str("<div class=\"pc-scroll max-h-[52vh] overflow-y-auto py-1\">");
    if hits.is_empty() {
        out.push_str("<div class=\"px-4 py-6 text-center text-[12.5px] text-[#888]\">Brak pasującego polecenia</div>");
    }
    for (label, hint, cmd) in &hits {
        out.push_str(&format!(
            "<button data-cmd=\"{cmd}\" class=\"flex w-full items-center gap-2 px-4 py-[7px] text-left text-[13px] text-[#1f1f1f] hover:bg-[#e8f0fb]\"><span class=\"w-3.5 shrink-0\"></span><span class=\"min-w-0 flex-1 truncate\">{}</span><span class=\"ml-6 whitespace-nowrap text-[11.5px] text-[#777]\">{}</span></button>",
            esc(label),
            esc(hint)
        ));
    }
    out.push_str("</div>");
    out.push_str(&format!(
        "<div class=\"flex items-center gap-3 border-t border-[#e6e6e6] bg-[#fafafa] px-3 py-1.5 text-[11.5px] text-[#777]\">{} polecenia · Enter uruchamia pierwsze · Esc zamyka</div>",
        hits.len()
    ));
    out.push_str("</div></div>");
    out
}

fn print_area(app: &App) -> String {
    let mut out = String::from("<div id=\"print-root\" class=\"hidden\">");
    let Some(doc) = app.active_doc() else { return out + "</div>" };
    // papier i orientacja
    let size = match (app.print.paper.as_str(), app.print.orient.as_str()) {
        ("auto", "auto") => String::new(),
        ("a4", "landscape") => "A4 landscape".to_string(),
        ("a4", _) => "A4 portrait".to_string(),
        ("letter", "landscape") => "Letter landscape".to_string(),
        ("letter", _) => "Letter portrait".to_string(),
        ("legal", "landscape") => "Legal landscape".to_string(),
        ("legal", _) => "Legal portrait".to_string(),
        (_, "landscape") => "A4 landscape".to_string(),
        (_, "portrait") => "A4 portrait".to_string(),
        _ => String::new(),
    };
    if !size.is_empty() {
        out.push_str(&format!("<style>@page{{size:{size};margin:0}}</style>"));
    }
    let filter = match app.print.color.as_str() {
        "gray" => "filter:grayscale(1);",
        "bw" => "filter:grayscale(1) contrast(1.6);",
        _ => "",
    };
    let width = match app.print.fit.as_str() {
        "actual" => "100%".to_string(),
        "shrink" => "100%".to_string(),
        "custom" => format!("{:.0}%", app.print.scale.clamp(10.0, 400.0)),
        _ => "100%".to_string(),
    };
    for idx in app.print_indices() {
        let Some(page) = doc.pages.get(idx) else { continue };
        let key = app.page_svg_key(page);
        let rotate = if app.print.orient == "landscape" && app.print.paper != "auto" {
            "transform:rotate(90deg);transform-origin:top left;"
        } else {
            ""
        };
        out.push_str(&format!(
            "<div class=\"print-page\" style=\"margin:0 auto;{rotate}\">"
        ));
        out.push_str(&format!(
            "<div style=\"position:relative;width:{width};margin:0 auto\">"
        ));
        match key {
            Some(key) => out.push_str(&format!(
                "<img data-svg=\"{key}\" alt=\"Strona {}\" style=\"width:100%;display:block;{filter}\" />",
                idx + 1
            )),
            None => out.push_str("<div>Pusta strona</div>"),
        }
        out.push_str(&wm_overlay(doc, idx, None));
        out.push_str(&hf_overlay(doc, idx, None));
        out.push_str("</div>");
        out.push_str("</div>");
    }
    out + "</div>"
}

pub fn icons_count() -> usize {
    icons::ICONS.len()
}

pub fn page_label(app: &App) -> String {
    app.active_doc()
        .map(|d| format!("{} – PdfForge", strip_pdf_ext(&d.name)))
        .unwrap_or_else(|| "PdfForge".to_string())
}

pub fn style_pct(v: f64) -> String {
    pct(v)
}

pub fn export_icon(name: &str, size: u32) -> String {
    icon(name, size)
}
