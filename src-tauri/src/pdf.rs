//! PDF export: converts the diagram's standalone SVG into a one-page vector
//! PDF sized to the diagram, with text embedded as real (subsetted) fonts.

use std::sync::{Arc, OnceLock};
use svg2pdf::usvg;

/// System fonts, loaded once on first export (loading takes a moment).
fn fonts() -> Arc<usvg::fontdb::Database> {
    static DB: OnceLock<Arc<usvg::fontdb::Database>> = OnceLock::new();
    DB.get_or_init(|| {
        let mut db = usvg::fontdb::Database::new();
        db.load_system_fonts();
        // Generic families used by the diagram renderer's font stack.
        for family in ["Helvetica Neue", "Helvetica", "Arial", "Liberation Sans", "DejaVu Sans"] {
            if db.faces().any(|f| f.families.iter().any(|(n, _)| n == family)) {
                db.set_sans_serif_family(family);
                break;
            }
        }
        Arc::new(db)
    })
    .clone()
}

/// Renders SVG markup to PDF bytes. One SVG pixel becomes 1/96 inch, matching
/// how the diagram measures on screen.
pub fn svg_to_pdf(svg: &str) -> Result<Vec<u8>, String> {
    let options = usvg::Options { fontdb: fonts(), ..usvg::Options::default() };
    let tree = usvg::Tree::from_str(svg, &options).map_err(|e| format!("The diagram could not be read for PDF export: {e}"))?;
    let page = svg2pdf::PageOptions { dpi: 96.0 };
    svg2pdf::to_pdf(&tree, svg2pdf::ConversionOptions::default(), page).map_err(|e| format!("PDF export failed: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn converts_a_diagram_with_text() {
        let svg = r##"<svg xmlns="http://www.w3.org/2000/svg" width="300" height="120" viewBox="0 0 300 120">
            <rect x="10" y="10" width="200" height="80" fill="#fff" stroke="#2b2f36"/>
            <text x="20" y="40" font-family="'Helvetica Neue', Helvetica, Arial, sans-serif" font-size="13">Customer</text>
        </svg>"##;
        let pdf = svg_to_pdf(svg).unwrap();
        assert!(pdf.starts_with(b"%PDF"));
        // 300 px at 96 dpi = 225 pt wide.
        let text = String::from_utf8_lossy(&pdf);
        assert!(text.contains("225"), "page size not found");
    }

    #[test]
    fn rejects_invalid_svg() {
        assert!(svg_to_pdf("<not svg").is_err());
    }
}
