fn main() {
    // The migrations are compiled into the binary, so rebuild when one changes.
    println!("cargo:rerun-if-changed=migrations");
}
