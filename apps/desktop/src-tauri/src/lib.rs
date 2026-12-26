use tauri::menu::{MenuBuilder, MenuItemBuilder, SubmenuBuilder};
use tauri::{Emitter, Manager};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut builder = tauri::Builder::default();

    // single-instance MUST be registered before deep-link per Tauri v2 contract.
    #[cfg(desktop)]
    {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| {
            if let Some(win) = app.get_webview_window("main") {
                let _ = win.show();
                let _ = win.unminimize();
                let _ = win.set_focus();
            }
        }));
    }

    builder = builder
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_opener::init());

    builder
        .setup(|app| {
            #[cfg(desktop)]
            {
                app.handle().plugin(tauri_plugin_window_state::Builder::default().build())?;

                // Native application menu (Submenus at top level so macOS renders cleanly).
                let about_item = MenuItemBuilder::with_id("kaizen:about", "About Kaizen").build(app)?;
                let settings_item = MenuItemBuilder::with_id("kaizen:open-settings", "Settings…")
                    .accelerator("CmdOrCtrl+,")
                    .build(app)?;
                let app_menu = SubmenuBuilder::new(app, "Kaizen")
                    .item(&about_item)
                    .separator()
                    .item(&settings_item)
                    .separator()
                    .quit()
                    .build()?;

                let new_chat_item = MenuItemBuilder::with_id("kaizen:new-chat", "New Chat")
                    .accelerator("CmdOrCtrl+N")
                    .build(app)?;
                let file_menu = SubmenuBuilder::new(app, "File")
                    .item(&new_chat_item)
                    .close_window()
                    .build()?;

                let edit_menu = SubmenuBuilder::new(app, "Edit")
                    .undo()
                    .redo()
                    .separator()
                    .cut()
                    .copy()
                    .paste()
                    .select_all()
                    .build()?;

                let toggle_sidebar_item =
                    MenuItemBuilder::with_id("kaizen:toggle-sidebar", "Toggle Sidebar")
                        .accelerator("CmdOrCtrl+B")
                        .build(app)?;
                let view_menu = SubmenuBuilder::new(app, "View")
                    .item(&toggle_sidebar_item)
                    .build()?;

                let window_menu = SubmenuBuilder::new(app, "Window")
                    .minimize()
                    .maximize()
                    .close_window()
                    .build()?;

                let menu = MenuBuilder::new(app)
                    .items(&[&app_menu, &file_menu, &edit_menu, &view_menu, &window_menu])
                    .build()?;

                app.set_menu(menu)?;

                app.on_menu_event(|app_handle, event| {
                    let id = event.id().0.as_str();
                    match id {
                        "kaizen:new-chat"
                        | "kaizen:open-settings"
                        | "kaizen:toggle-sidebar"
                        | "kaizen:about" => {
                            let _ = app_handle.emit(id, ());
                        }
                        _ => {}
                    }
                });
            }

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running Kaizen desktop application");
}
