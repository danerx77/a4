//! Tiny HTML helpers – the port uses the very same Tailwind classes as the
//! React components, so the compiled CSS gives an identical look.

pub fn esc(s: &str) -> String {
    let mut out = String::with_capacity(s.len() + 8);
    for ch in s.chars() {
        match ch {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&#39;"),
            c => out.push(c),
        }
    }
    out
}

pub fn icon(name: &str, size: u32) -> String {
    match crate::icons::icon_path(name) {
        Some(path) => format!(
            "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"{size}\" height=\"{size}\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" class=\"shrink-0\">{path}</svg>"
        ),
        None => format!("<span style=\"display:inline-block;width:{size}px;height:{size}px\"></span>"),
    }
}

pub fn icon_c(name: &str, size: u32, class: &str) -> String {
    match crate::icons::icon_path(name) {
        Some(path) => format!(
            "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"{size}\" height=\"{size}\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" class=\"{class}\">{path}</svg>"
        ),
        None => String::new(),
    }
}

/// Button used across the chrome (`Btn` in the TypeScript ToolStrip).
pub fn btn(icon_name: &str, label: Option<&str>, title: &str, cmd: &str, disabled: bool, active: bool, caret: bool) -> String {
    let cls = if disabled {
        "flex h-8 items-center gap-1.5 rounded-md px-2 text-[12.5px] transition-colors cursor-not-allowed text-[#b5b5b5]"
    } else if active {
        "flex h-8 items-center gap-1.5 rounded-md px-2 text-[12.5px] transition-colors bg-[#d6e6fb] text-[#0b4fa8]"
    } else {
        "flex h-8 items-center gap-1.5 rounded-md px-2 text-[12.5px] transition-colors text-[#333] hover:bg-[#ececec]"
    };
    let mut out = format!(
        "<button type=\"button\" title=\"{title}\" aria-label=\"{title}\"{} data-cmd=\"{cmd}\" class=\"{cls}\">{}",
        if disabled { " disabled" } else { "" },
        icon(icon_name, 16)
    );
    if let Some(label) = label {
        out.push_str(&format!("<span class=\"hidden xl:inline whitespace-nowrap\">{}</span>", esc(label)));
    }
    if caret {
        out.push_str(&format!("<span class=\"-ml-0.5 opacity-60\">{}</span>", icon("ChevronDown", 12)));
    }
    out.push_str("</button>");
    out
}

pub fn sep() -> &'static str {
    "<div class=\"mx-1 h-5 w-px bg-[#d8d8d8]\"></div>"
}

pub fn text_input(bind: &str, value: &str, class: &str) -> String {
    format!(
        "<input type=\"text\" data-bind=\"{bind}\" data-focus=\"{bind}\" value=\"{}\" class=\"{class}\" />",
        esc(value)
    )
}

pub fn number_input(bind: &str, value: f64, min: f64, max: f64, step: f64, class: &str) -> String {
    format!(
        "<input type=\"number\" data-bind=\"{bind}\" data-focus=\"{bind}\" value=\"{}\" min=\"{min}\" max=\"{max}\" step=\"{step}\" class=\"{class}\" />",
        trim_num(value)
    )
}

pub fn checkbox(bind: &str, checked: bool, label: &str, class: &str) -> String {
    format!(
        "<label class=\"{class}\"><input type=\"checkbox\" data-bind=\"{bind}\"{} class=\"h-3.5 w-3.5 accent-[#1473e6]\" />{}</label>",
        if checked { " checked" } else { "" },
        esc(label)
    )
}

pub fn select(bind: &str, value: &str, options: &[(&str, &str)], class: &str) -> String {
    let mut out = format!("<select data-bind=\"{bind}\" data-focus=\"{bind}\" class=\"{class}\">");
    for (val, label) in options {
        out.push_str(&format!(
            "<option value=\"{}\"{}>{}</option>",
            esc(val),
            if *val == value { " selected" } else { "" },
            esc(label)
        ));
    }
    out.push_str("</select>");
    out
}

pub fn trim_num(v: f64) -> String {
    if (v - v.round()).abs() < 1e-9 {
        format!("{}", v.round() as i64)
    } else {
        let mut s = format!("{v:.2}");
        while s.ends_with('0') {
            s.pop();
        }
        if s.ends_with('.') {
            s.pop();
        }
        s
    }
}

pub fn pct(v: f64) -> String {
    format!("{v:.4}")
}

/// Multi line text area
pub fn textarea(bind: &str, value: &str, rows: u32, class: &str) -> String {
    format!(
        "<textarea rows=\"{rows}\" data-bind=\"{bind}\" data-focus=\"{bind}\" class=\"{class}\">{}</textarea>",
        esc(value)
    )
}

pub fn badge(text: &str, class: &str) -> String {
    format!("<span class=\"{class}\">{}</span>", esc(text))
}
