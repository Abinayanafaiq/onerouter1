import { PackageCatalog } from "../beli-paket/package-catalog";

export const dynamic = "force-dynamic";

export default function PromoPackagesPage() {
  return <PackageCatalog promoOnly />;
}
