// src/index.d.ts
declare module "nestjs-convert-to-curl" {
  import type { AxiosError, AxiosRequestConfig } from "axios";

  export const MASK = "******";
  export const DEFAULT_MASKED_HEADERS: string[];

  /**
   * What to mask in the generated cURL.
   * Passwords in the URL and in `auth` are always masked.
   */
  export type AnonymizeOptions = {
    /** JSON body fields (`employee.cpf`). A non-JSON body is masked entirely. */
    body?: string[];
    /** Header names, case-insensitive. Defaults to `DEFAULT_MASKED_HEADERS`; `[]` disables it. */
    headers?: string[];
    /** Query string / `params` keys, case-insensitive. */
    query?: string[];
  };

  export class AxiosConverter {
    /**
     * Converts an Axios config (or an Axios error, through its `.config`) into a cURL command.
     * @param request Axios config or an object with `.config`
     * @param anonymize Body fields to mask (legacy array form) or `AnonymizeOptions`
     */
    static toCurl(
      request?: AxiosRequestConfig | AxiosError,
      anonymize?: string[] | AnonymizeOptions,
    ): string;
  }
}