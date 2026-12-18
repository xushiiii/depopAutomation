/**
 * Men's form category/subcategory -> Vinted catalog path.
 * Loaded before content.js; exposed on window.VintedMensMap.
 */
(function () {
  const MEN = { id: "catalog-5" };
  const CLOTHING = { id: "catalog-2050" };
  const SHOES = { id: "catalog-1231" };

  const branch = (id) => ({ id });
  const leaf = (id) => ({ id, leaf: true });

  function path(...steps) {
    return [MEN, ...steps];
  }

  // Form keys: "Category|Subcategory" (case-insensitive subcategory).
  const MENS_CATEGORY_PATHS = {
    // Tops — Men → Clothing → Tops & T-shirts
    "tops|t-shirts": path(
      CLOTHING,
      branch("catalog-76"),
      branch("catalog-77"),
      leaf("catalog-1807"),
    ), // Print T-shirts (default)
    "tops|hoodies": path(CLOTHING, branch("catalog-76"), leaf("catalog-267")),
    "tops|sweatshirts": path(CLOTHING, branch("catalog-76"), leaf("catalog-267")),
    "tops|jumpers": path(CLOTHING, branch("catalog-79"), leaf("catalog-1813")),
    "tops|cardigans": path(CLOTHING, branch("catalog-76"), leaf("catalog-266")),
    "tops|shirts": path(CLOTHING, branch("catalog-76"), leaf("catalog-536")),
    "tops|polo shirts": path(CLOTHING, branch("catalog-76"), leaf("catalog-5492")),
    "tops|other": path(CLOTHING, branch("catalog-79"), leaf("catalog-268")),

    // Bottoms — Men → Clothing
    "bottoms|jeans": path(
      CLOTHING,
      branch("catalog-257"),
      leaf("catalog-1819"),
    ), // Straight fit jeans (default)
    "bottoms|sweatpants": path(CLOTHING, branch("catalog-34"), leaf("catalog-1821")),
    "bottoms|trousers": path(CLOTHING, branch("catalog-34"), leaf("catalog-261")),
    "bottoms|shorts": path(CLOTHING, branch("catalog-80"), leaf("catalog-272")),
    "bottoms|leggings": path(CLOTHING, branch("catalog-34"), leaf("catalog-259")),

    // Footwear — Men → Shoes
    "footwear|trainers": path(SHOES, leaf("catalog-1242")), // Sneakers
    "footwear|boots": path(SHOES, branch("catalog-1233"), leaf("catalog-2661")), // Chelsea default
    "footwear|loafers": path(SHOES, leaf("catalog-2656")),
    "footwear|other": path(SHOES, leaf("catalog-1242")),
  };

  const FORM_CONDITION_TO_VINTED = {
    "brand new": "condition-6",
    "like new": "condition-2",
    "used - excellent": "condition-2",
    "used - good": "condition-3",
    "used - fair": "condition-4",
  };

  const FORM_COLOR_TO_VINTED = {
    black: "color-1",
    grey: "color-3",
    gray: "color-3",
    white: "color-12",
    brown: "color-2",
    tan: "color-4",
    cream: "color-20",
    yellow: "color-8",
    red: "color-7",
    burgundy: "color-23",
    orange: "color-11",
    pink: "color-5",
    purple: "color-6",
    blue: "color-9",
    navy: "color-27",
    green: "color-10",
    khaki: "color-16",
    multi: "color-15",
    silver: "color-13",
    gold: "color-14",
  };

  const FORM_MATERIAL_TO_VINTED = {
    acrylic: "material-43",
    canvas: "material-441",
    cotton: "material-44",
    polyester: "material-45",
    leather: "material-48",
    nylon: "material-52",
    silk: "material-49",
    wool: "material-46",
  };

  function normalizeKey(category, subcategory) {
    return `${String(category || "").trim().toLowerCase()}|${String(subcategory || "").trim().toLowerCase()}`;
  }

  function includesValue(values, wanted) {
    return (values || []).some(
      (value) => String(value).trim().toLowerCase() === wanted,
    );
  }

  function getCategoryPath(category, subcategory, types = [], fits = []) {
    const key = normalizeKey(category, subcategory);
    let mapped = MENS_CATEGORY_PATHS[key];

    // Refine broad Depop choices using existing Type / Fit selections.
    if (key === "bottoms|jeans") {
      if (includesValue(types, "ripped") || includesValue(types, "distressed")) {
        mapped = path(CLOTHING, branch("catalog-257"), leaf("catalog-1816"));
      } else if (includesValue(fits, "straight leg")) {
        mapped = path(CLOTHING, branch("catalog-257"), leaf("catalog-1819"));
      }
    } else if (key === "footwear|trainers") {
      const sportTypeMap = {
        basketball: "catalog-2672",
        gym: "catalog-1467",
        running: "catalog-1453",
        tennis: "catalog-2686",
      };
      const matchedType = (types || [])
        .map((value) => String(value).trim().toLowerCase())
        .find((value) => sportTypeMap[value]);
      if (matchedType) {
        mapped = path(
          SHOES,
          branch("catalog-1452"),
          leaf(sportTypeMap[matchedType]),
        );
      }
    } else if (key === "footwear|boots") {
      if (includesValue(types, "military") || includesValue(types, "biker")) {
        mapped = path(
          SHOES,
          branch("catalog-1233"),
          leaf("catalog-2662"),
        );
      }
    }

    if (!mapped) {
      return null;
    }
    return mapped.map((step) => ({ ...step }));
  }

  function getSizeKind(category) {
    const normalized = String(category || "").trim().toLowerCase();
    if (normalized === "footwear") {
      return "shoes";
    }
    if (normalized === "bottoms") {
      return "pants";
    }
    return "tops";
  }

  function normalizeSizeLabel(size, sizeKind) {
    let raw = String(size || "").trim();
    if (!raw) {
      return raw;
    }
    // Depop waist sizes use 33"; Vinted does not — strip inch markers first.
    raw = raw.replace(/["\u2033\u201d]/g, "").replace(/\s*in(?:ches)?\.?\s*$/i, "").trim();

    if (sizeKind === "shoes") {
      return raw.replace(/^uk\s*/i, "").trim();
    }

    if (sizeKind === "pants") {
      const upper = raw.toUpperCase();
      if (/^W\d+(\.\d+)?$/.test(upper)) {
        return upper;
      }
      // Form often uses 36" / 36 in — Vinted wants W36.
      const match = raw.replace(/,/g, "").match(/(\d+(?:\.\d+)?)/);
      if (match) {
        return `W${match[1]}`;
      }
      return upper;
    }

    return raw.toUpperCase();
  }

  function isWomen(gender) {
    return /^(female|women|woman|womens|women's)$/i.test(String(gender || "").trim());
  }

  function getSizeSectionLabel(sizeKind, gender) {
    const who = isWomen(gender) ? "Women's" : "Men's";
    if (sizeKind === "shoes") {
      return `${who} shoes`;
    }
    if (sizeKind === "pants") {
      return `${who} pants`;
    }
    return `${who} sizes`;
  }

  window.VintedMensMap = {
    MENS_CATEGORY_PATHS,
    FORM_CONDITION_TO_VINTED,
    FORM_COLOR_TO_VINTED,
    FORM_MATERIAL_TO_VINTED,
    getCategoryPath,
    getSizeKind,
    normalizeSizeLabel,
    getSizeSectionLabel,
    isWomen,
  };
})();
