import React, { useMemo } from "react";
import { Link, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useLanguage } from "@/context/LanguageContext";
import SEOHead from "@/components/seo/SEOHead";
import { cn } from "@/lib/utils";

// A "Pick family": every approved variety catalogued under the same base Pick
// number in one country (e.g. Ottoman Pick 25 → 25a1 … 25c1). Route:
// /catalog/:country/pick/:pick. Crawlers get a pre-rendered version of this
// page from the generate-catalog-pages edge function.

type FamilyRow = {
  id: string;
  country: string;
  pick_number: string | null;
  extended_pick_number: string | null;
  face_value: string | null;
  gregorian_year: string | null;
  islamic_year: string | null;
  signatures_front: string[] | string | null;
  signatures_back: string[] | string | null;
  seal_names: string | null;
  printer: string | null;
  serial_numbering: string | null;
  turk_catalog_number: string | null;
  sultan_name: string | null;
  security_element: string | null;
  front_picture_watermarked: string | null;
  front_picture_thumbnail: string | null;
};

// Same fields, in the same order, as the static page generator.
const COMPARE_FIELDS: { key: keyof FamilyRow; label: string }[] = [
  { key: "gregorian_year", label: "year" },
  { key: "signatures_front", label: "frontSignatures" },
  { key: "signatures_back", label: "backSignatures" },
  { key: "seal_names", label: "seal" },
  { key: "printer", label: "printer" },
  { key: "islamic_year", label: "islamicDate" },
  { key: "serial_numbering", label: "serial" },
  { key: "turk_catalog_number", label: "turkCatalog" },
  { key: "security_element", label: "securityElement" },
];

const asText = (v: unknown): string => {
  if (v === null || v === undefined) return "";
  if (Array.isArray(v)) return v.map((x) => String(x ?? "").trim()).filter(Boolean).join(" / ");
  return String(v).trim();
};

const pickRef = (b: FamilyRow) => asText(b.extended_pick_number || b.pick_number);

async function fetchFamily(country: string, pick: string): Promise<FamilyRow[]> {
  const { data, error } = await supabase
    .from("detailed_banknotes")
    .select(
      "id, country, pick_number, extended_pick_number, face_value, gregorian_year, islamic_year, signatures_front, signatures_back, seal_names, printer, serial_numbering, turk_catalog_number, sultan_name, security_element, front_picture_watermarked, front_picture_thumbnail"
    )
    .eq("country", country)
    .eq("pick_number", pick)
    .eq("is_approved", true);
  if (error) throw error;
  return ((data || []) as FamilyRow[]).sort((a, b) =>
    pickRef(a).localeCompare(pickRef(b), "en", { numeric: true })
  );
}

const CatalogFamily: React.FC = () => {
  const { country: rawCountry = "", pick: rawPick = "" } = useParams();
  const country = decodeURIComponent(rawCountry);
  const pick = decodeURIComponent(rawPick);
  const { t } = useTranslation(["catalog"]);
  const { direction, currentLanguage } = useLanguage();

  // Column names follow the banknote page: the catalog-number column uses the
  // per-country label set in the admin dashboard (e.g. Jordan → "Greysheet"),
  // and security_element shows as "Additional Information".
  const { data: countryLabels } = useQuery({
    queryKey: ["countryCatalogLabel", country],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("countries")
        .select("turk_catalog_label, turk_catalog_label_ar, turk_catalog_label_tr")
        .eq("name", country)
        .maybeSingle();
      if (error) throw error;
      // The generated Supabase types predate these columns.
      return data as unknown as {
        turk_catalog_label: string | null;
        turk_catalog_label_ar: string | null;
        turk_catalog_label_tr: string | null;
      } | null;
    },
    enabled: Boolean(country),
    staleTime: 10 * 60 * 1000,
  });
  const columnLabel = (f: (typeof COMPARE_FIELDS)[number]) => {
    if (f.key === "turk_catalog_number") {
      const custom =
        (currentLanguage === "ar" && countryLabels?.turk_catalog_label_ar) ||
        (currentLanguage === "tr" && countryLabels?.turk_catalog_label_tr) ||
        countryLabels?.turk_catalog_label;
      return custom || t("details.turkCatalogNumber");
    }
    if (f.key === "security_element") return t("details.securityElement");
    return t(`family.${f.label}`);
  };

  const { data: family = [], isLoading } = useQuery({
    queryKey: ["catalogFamily", country, pick],
    queryFn: () => fetchFamily(country, pick),
    enabled: Boolean(country && pick),
  });

  const fields = useMemo(
    () => COMPARE_FIELDS.filter((f) => new Set(family.map((b) => asText(b[f.key]))).size > 1),
    [family]
  );

  const faceValues = [...new Set(family.map((b) => asText(b.face_value)).filter(Boolean))].join(" / ");
  const years = family.map((b) => Number(b.gregorian_year)).filter((y) => !isNaN(y) && y > 0);
  const yearRange = years.length
    ? Math.min(...years) === Math.max(...years)
      ? String(years[0])
      : `${Math.min(...years)}–${Math.max(...years)}`
    : "";
  const heading = `${country} Pick ${pick}${faceValues ? ` – ${faceValues}` : ""}${yearRange ? ` ${yearRange}` : ""}`;
  const catalogPath = `/catalog/${encodeURIComponent(country)}`;

  return (
    <div className="w-full px-3 sm:px-6 py-8" dir={direction}>
      <SEOHead
        title={`Pick ${pick}${faceValues ? ` – ${faceValues}` : ""} ${country} Banknote${yearRange ? ` ${yearRange}` : ""} · ${family.length} varieties | OttoCollect`}
        description={`All ${family.length} varieties of the ${faceValues} ${country} banknote, Pick ${pick} (${family.map(pickRef).join(", ")}), compared with photos.`}
        canonical={`https://ottocollect.com${catalogPath}/pick/${encodeURIComponent(pick)}`}
        noindex={!isLoading && family.length < 2}
      />

      <div className="max-w-6xl mx-auto">
        <Link
          to={catalogPath}
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors duration-150 hover:text-foreground"
        >
          <ArrowLeft className={cn("h-4 w-4", direction === "rtl" && "rotate-180")} />
          <span>{t("family.backToCatalog", { country })}</span>
        </Link>

        <h1 className="mt-3 text-2xl sm:text-3xl font-semibold text-ottoman-900 dark:text-ottoman-100">
          <span>{heading}</span>
        </h1>

        {isLoading ? (
          <div className="mt-6 grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="aspect-[3/4] rounded-lg bg-muted animate-pulse" />
            ))}
          </div>
        ) : family.length < 2 ? (
          <p className="mt-6 text-muted-foreground">{t("family.notFound")}</p>
        ) : (
          <>
            <p className="mt-2 max-w-3xl text-muted-foreground">
              <span className="font-medium text-foreground">{t("family.varieties", { count: family.length })}</span>
              {" · "}
              {t("family.intro", { country, pick })}
            </p>

            <div className="mt-6 grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
              {family.map((b) => {
                const img = b.front_picture_watermarked || b.front_picture_thumbnail;
                const year = b.gregorian_year || b.islamic_year || "";
                return (
                  <Link
                    key={b.id}
                    to={`/catalog-banknote/${b.id}`}
                    className="group flex flex-col overflow-hidden rounded-lg border bg-card transition-[transform,box-shadow] duration-150 ease-out active:scale-[0.97] [@media(hover:hover)_and_(pointer:fine)]:hover:shadow-md"
                  >
                    <div className="aspect-[3/4] bg-muted flex items-center justify-center">
                      {img ? (
                        <img
                          src={img}
                          alt={`${b.face_value} ${country} banknote ${year} - Pick ${pickRef(b)}`}
                          loading="lazy"
                          className="h-full w-full object-contain"
                        />
                      ) : (
                        <span className="text-xs text-muted-foreground">{t("family.noImage")}</span>
                      )}
                    </div>
                    <div className="p-3">
                      <h3 className="font-semibold text-ottoman-900 dark:text-ottoman-100">
                        <span>Pick {pickRef(b)}</span>
                      </h3>
                      <p className="text-sm text-muted-foreground">
                        {b.face_value}
                        {year ? ` · ${year}` : ""}
                      </p>
                    </div>
                  </Link>
                );
              })}
            </div>

            {fields.length > 0 && (
              <section className="mt-8 rounded-lg border bg-card p-4 sm:p-6">
                <h2 className="text-lg font-semibold mb-3">
                  <span>{t("family.compare")}</span>
                </h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b text-muted-foreground">
                        <th className="py-2 pe-4 text-start font-medium">{t("family.pick")}</th>
                        {fields.map((f) => (
                          <th key={f.key} className="py-2 pe-4 text-start font-medium">
                            {columnLabel(f)}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {family.map((b) => (
                        <tr key={b.id} className="border-b last:border-0 align-top">
                          <td className="py-2 pe-4">
                            <Link to={`/catalog-banknote/${b.id}`} className="font-medium text-ottoman-700 dark:text-ottoman-300 hover:underline">
                              {pickRef(b)}
                            </Link>
                          </td>
                          {fields.map((f) => (
                            <td key={f.key} className="py-2 pe-4">
                              {asText(b[f.key]) || "—"}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
};

export default CatalogFamily;
