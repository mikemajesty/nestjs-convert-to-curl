import { AxiosError, AxiosRequestConfig } from "axios";

export const MASK = "******";

/**
 * What to mask in the generated cURL.
 * Passwords in the URL and in `auth` are always masked.
 * - `body`: JSON fields, with dot notation for nested ones (`employee.cpf`).
 *   A non-JSON body is masked entirely.
 * - `headers`: header names, case-insensitive (`authorization`, `cookie`).
 *   Defaults to `DEFAULT_MASKED_HEADERS`; a list replaces it, `[]` disables it.
 * - `query`: query string / `params` keys, case-insensitive (`api_key`).
 */
export const DEFAULT_MASKED_HEADERS = ["authorization", "cookie", "x-api-key"];

export type AnonymizeOptions = {
  body?: string[];
  headers?: string[];
  query?: string[];
};

const AXIOS_HEADER_GROUPS = ["common", "delete", "get", "head", "post", "put", "patch"];

export class AxiosConverter {
  /**
   * Converts an Axios request config (or an Axios error, through its `.config`) into a cURL command.
   * @param request Axios config or an object with `.config`
   * @param anonymize Body fields to mask (legacy array form) or `AnonymizeOptions`
   */
  static toCurl(request: AxiosRequestConfig | AxiosError = {}, anonymize: string[] | AnonymizeOptions = []): string {
    const config = ((request as AxiosError)?.config || request) as AxiosRequestConfig;
    if (!config) return "Axios config is required";

    const options = this.normalizeOptions(anonymize);
    const method = String(config.method || "GET").toUpperCase();
    const headers: Record<string, unknown> = config.headers || {};

    const parts = [
      "curl --location -g --request",
      method,
      this.quote(this.buildUrl(config, options.query)),
    ];

    const data: any = config.data;
    const isFormData = typeof FormData !== "undefined" && data instanceof FormData;

    // cURL generates its own multipart boundary, so the original Content-Type is dropped.
    parts.push(...this.buildHeaders(headers, options.headers, isFormData, !!config.auth));

    if (config.auth) {
      parts.push("--user", this.quote(`${config.auth.username ?? ""}:${MASK}`));
    }

    if (isFormData) {
      parts.push(...this.buildForm(data, options.body));
    } else {
      const body = this.buildBody(data, options.body);
      if (body !== undefined) parts.push("--data-raw", this.quote(body));
    }

    return parts.join(" ");
  }

  private static normalizeOptions(anonymize: string[] | AnonymizeOptions): Required<AnonymizeOptions> {
    if (Array.isArray(anonymize)) return { body: anonymize, headers: DEFAULT_MASKED_HEADERS, query: [] };

    return {
      body: anonymize?.body ?? [],
      headers: (anonymize?.headers ?? DEFAULT_MASKED_HEADERS).map((name) => name.toLowerCase()),
      query: (anonymize?.query ?? []).map((name) => name.toLowerCase()),
    };
  }

  private static buildHeaders(
    headers: Record<string, unknown>,
    masked: string[],
    dropContentType: boolean,
    hasAuth: boolean,
  ): string[] {
    return Object.keys(headers)
      .filter((key) => {
        const name = key.toLowerCase();
        if (headers[key] === undefined || AXIOS_HEADER_GROUPS.includes(key)) return false;
        if (dropContentType && name === "content-type") return false;
        // Axios replaces Authorization when `auth` is set.
        return !(hasAuth && name === "authorization");
      })
      .flatMap((key) => {
        const value = masked.includes(key.toLowerCase()) ? MASK : headers[key];
        return ["--header", this.quote(`${key}: ${value}`)];
      });
  }

  private static buildUrl(config: any, maskedQuery: string[]): string {
    let url: string = config.url || "";
    const isAbsolute = /^([a-z][a-z0-9+.-]*:)?\/\//i.test(url);

    if (config.baseURL && (!isAbsolute || config.allowAbsoluteUrls === false)) {
      url = url
        ? `${config.baseURL.replace(/\/+$/, "")}/${url.replace(/^\/+/, "")}`
        : config.baseURL;
    }

    const hashStart = url.indexOf("#");
    const hash = hashStart === -1 ? "" : url.slice(hashStart);
    let fullUrl = hashStart === -1 ? url : url.slice(0, hashStart);

    const queryString = this.serializeParams(config.params, config.paramsSerializer);
    if (queryString) fullUrl += (fullUrl.includes("?") ? "&" : "?") + queryString;

    return this.maskQuery(this.maskUrlPassword(fullUrl), maskedQuery) + hash;
  }

  private static serializeParams(params: any, serializer: any): string {
    if (!params) return "";
    if (typeof serializer === "function") return serializer(params);
    if (typeof serializer?.serialize === "function") return serializer.serialize(params, serializer);
    if (params instanceof URLSearchParams) return params.toString();

    const query = new URLSearchParams();
    const append = (key: string, value: any): void => {
      if (value === undefined || value === null) return;
      if (value instanceof Date) query.append(key, value.toISOString());
      else if (Array.isArray(value)) {
        value.forEach((item, i) =>
          append(item !== null && typeof item === "object" ? `${key}[${i}]` : `${key}[]`, item),
        );
      } else if (typeof value === "object") {
        Object.entries(value).forEach(([k, v]) => append(`${key}[${k}]`, v));
      } else query.append(key, String(value));
    };

    Object.entries(params).forEach(([key, value]) => append(key, value));
    return query.toString();
  }

  private static maskUrlPassword(url: string): string {
    return url.replace(/^([a-z][a-z0-9+.-]*:\/\/[^/?#@:]*):[^/?#]*@/i, `$1:${MASK}@`);
  }

  // String-based on purpose: rebuilding through `URL` would re-encode the rest of the URL.
  private static maskQuery(url: string, masked: string[]): string {
    const start = url.indexOf("?");
    if (!masked.length || start === -1) return url;

    return url.slice(0, start + 1) + this.maskPairs(url.slice(start + 1), masked);
  }

  // `a[b]` matches `a.b` and `a`.
  private static maskPairs(input: string, masked: string[]): string {
    const wanted = masked.map((field) => field.toLowerCase());

    return input
      .split("&")
      .map((pair) => {
        const [rawKey] = pair.split("=");
        const path = this.decode(rawKey)
          .toLowerCase()
          .replace(/\[\d*\]/g, "")
          .replace(/\[([^\]]*)\]/g, ".$1");
        const hit = wanted.some((f) => path === f || path.startsWith(`${f}.`));
        return hit ? `${rawKey}=${MASK}` : pair;
      })
      .join("&");
  }

  private static buildForm(data: any, masked: string[]): string[] {
    const parts: string[] = [];
    data.forEach((value: unknown, key: string) => {
      const text = masked.includes(key)
        ? MASK
        : typeof value === "string" ? value : "[File]";
      parts.push("--form-string", this.quote(`${key}=${text}`));
    });
    return parts;
  }

  private static buildBody(data: any, masked: string[]): string | undefined {
    if (data === undefined || data === null || data === "") return undefined;

    if (typeof data !== "string") {
      if (data instanceof URLSearchParams) {
        const form = data.toString();
        return masked.length ? MASK : form;
      }
      if (typeof Buffer !== "undefined" && Buffer.isBuffer(data)) return "[Buffer]";
      if (data instanceof ArrayBuffer || ArrayBuffer.isView(data)) return "[Binary]";
      // `form-data` package and streams can't be read without consuming them.
      if (typeof data.pipe === "function") return "[Stream]";
    }

    const body = typeof data === "string" ? data : JSON.stringify(data);
    return masked.length ? this.anonymizeBody(body, masked) : body;
  }

  // Only JSON is masked field by field. Otherwise, nothing of the body is shown.
  private static anonymizeBody(body: string, masked: string[]): string {
    try {
      const parsed = JSON.parse(body);
      if (parsed === null || typeof parsed !== "object") return MASK;

      masked.forEach((field) => {
        this.maskPath(parsed, [field]); // literal key, even with dots
        this.maskPath(parsed, field.split("."));
      });
      return JSON.stringify(parsed);
    } catch {
      return MASK;
    }
  }

  private static maskPath(node: any, path: string[]): void {
    if (node === null || typeof node !== "object") return;
    if (Array.isArray(node)) {
      node.forEach((item) => this.maskPath(item, path));
      return;
    }

    const [key, ...rest] = path;
    if (!Object.prototype.hasOwnProperty.call(node, key)) return;
    if (rest.length) this.maskPath(node[key], rest);
    else node[key] = MASK;
  }

  // POSIX single-quote escaping: the only character that ends a single-quoted string is `'`.
  private static quote(value: string): string {
    return `'${value.replace(/'/g, `'\\''`)}'`;
  }

  private static decode(value: string): string {
    try {
      return decodeURIComponent(value.replace(/\+/g, " "));
    } catch {
      return value;
    }
  }
}
