"use client";

import Link from "next/link";
import { ImageIcon, ArrowUpRight } from "lucide-react";
import { useWorkspace } from "../shell";
import { LoadError, Loading } from "../ui";
import { useResource } from "@/lib/use-resource";
import type { BrandAsset, PageResult } from "@/lib/brand-workbench";

export function WorkflowReferences({
  brandId,
  brandName,
}: {
  brandId: string;
  brandName?: string;
}) {
  const { workspace } = useWorkspace();
  const resource = useResource<PageResult<BrandAsset>>(
    `/workspaces/${workspace.id}/brand/assets?brand_id=${encodeURIComponent(brandId)}&limit=2`,
  );
  return (
    <section className="bw-reference-section" aria-label="品牌参考资料">
      <header className="bw-aside-heading">
        <h2>品牌参考资料</h2>
        <ImageIcon size={17} aria-hidden="true" />
      </header>
      <p className="bw-aside-caption">
        {brandName || "当前品牌"} · 品牌资料，不作为本次交付
      </p>
      {resource.loading ? (
        <Loading label="正在加载品牌资料" />
      ) : resource.error ? (
        <LoadError message={resource.error} retry={resource.reload} />
      ) : !resource.data?.items.length ? (
        <div className="bw-reference-empty">
          <ImageIcon size={22} />
          <span>暂无品牌图片</span>
        </div>
      ) : (
        <div
          className="bw-reference-grid"
          data-single={resource.data.items.length === 1}
        >
          {resource.data.items.map((asset) => (
            <a
              key={asset.id}
              href={asset.content_url}
              target="_blank"
              rel="noreferrer"
              aria-label={`查看品牌参考图 ${asset.filename}`}
              title={asset.filename}
            >
              <img
                src={asset.content_url}
                alt={`品牌参考图：${asset.filename}`}
                width={asset.width}
                height={asset.height}
                loading="lazy"
              />
              <span>{asset.filename}</span>
            </a>
          ))}
        </div>
      )}
      <Link
        href={`/app/${workspace.id}/assets`}
        className="text-link bw-aside-link"
      >
        资料库 <span>{resource.data?.total ?? ""}</span>
        <ArrowUpRight size={14} />
      </Link>
    </section>
  );
}
