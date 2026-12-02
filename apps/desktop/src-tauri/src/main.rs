// En Windows no se abre una consola detrás de la ventana.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    nahizu_sensei_lib::run()
}
