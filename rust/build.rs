fn main() {
    if std::env::var_os("CARGO_CFG_WINDOWS").is_some() {
        let mut res = winresource::WindowsResource::new();
        if std::path::Path::new("res/app.ico").exists() {
            res.set_icon("res/app.ico");
        }
        res.set("ProductName", "Age of Empires III: Remastered (Rust)");
        res.set("FileDescription", "Age of Empires III: Remastered — Native Rust PBR 3D RTS");
        let _ = res.compile();
    }
}
