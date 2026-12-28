import "./brief-sources.css";

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}
function text(value: unknown) {
  return typeof value === "string" ? value : "";
}
function revision(value: unknown) {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0
    ? `修订 ${value}`
    : "";
}
function imageUrl(value: unknown) {
  const url = text(value);
  return /^(\/(?!\/)|https?:\/\/)/i.test(url) ? url : undefined;
}

export function BriefSourceSummary({
  snapshot,
  title = "需求关联资料",
  heading = true,
}: {
  snapshot?: unknown;
  title?: string;
  heading?: boolean;
}) {
  const source = record(snapshot);
  const brand = record(source.brand);
  const product = record(source.product);
  const sku = record(source.sku);
  const media = (Array.isArray(source.media) ? source.media : [])
    .map(record)
    .filter((item) => imageUrl(item.content_url));
  const parameters = (Array.isArray(sku.parameters) ? sku.parameters : [])
    .map(record)
    .filter((item) => text(item.key) && text(item.value));
  const present =
    text(brand.name) || text(product.name) || text(sku.name) || media.length;
  return (
    <section className="bs-summary" aria-label={title}>
      {heading && (
        <header>
          <h2>{title}</h2>
        </header>
      )}
      {!present ? (
        <p className="cat-muted">未记录关联资料</p>
      ) : (
        <>
          <dl className="bs-source-facts">
            {text(brand.name) && (
              <div>
                <dt>品牌</dt>
                <dd>
                  {text(brand.name)} <small>{revision(brand.version)}</small>
                </dd>
              </div>
            )}
            {text(product.name) && (
              <div>
                <dt>商品</dt>
                <dd>
                  {text(product.name)}{" "}
                  <small>{revision(product.version)}</small>
                </dd>
              </div>
            )}
            {text(sku.name) && (
              <div>
                <dt>SKU</dt>
                <dd>
                  {text(sku.code)} · {text(sku.name)}{" "}
                  <small>{revision(sku.version)}</small>
                </dd>
              </div>
            )}
            {parameters.map((item, index) => (
              <div key={index}>
                <dt>{text(item.key)}</dt>
                <dd>
                  {text(item.value)} {text(item.unit)}
                </dd>
              </div>
            ))}
          </dl>
          {text(product.description) && (
            <p className="cat-prose">{text(product.description)}</p>
          )}
          {text(brand.guidelines) && (
            <details>
              <summary>品牌规范快照</summary>
              <p className="cat-prose">{text(brand.guidelines)}</p>
            </details>
          )}
          {media.length > 0 && (
            <>
              <h3>选定参考图片 · {media.length}</h3>
              <div className="bs-media-summary">
                {media.map((item, index) => (
                  <figure key={text(item.id) || index}>
                    <a
                      href={imageUrl(item.content_url)}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <img
                        src={imageUrl(item.content_url)}
                        alt={text(item.filename) || "参考图片"}
                        loading="lazy"
                        decoding="async"
                      />
                    </a>
                    <figcaption>{text(item.filename)}</figcaption>
                  </figure>
                ))}
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}
