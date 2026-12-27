//! Write the whole catalog to standard output as one stream, for `list_titles` to read.
//!
//! Run with: cargo run --bin send_catalog | cargo run --bin list_titles
use catalog_streams::catalog_stream;
use std::io::Write;

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    let bytes = catalog_stream().await?;

    std::io::stdout().write_all(&bytes)?;
    Ok(())
}
