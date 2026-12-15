import { execFileSync } from "child_process";

import {
  AxiosError,
  AxiosHeaders,
  InternalAxiosRequestConfig,
  RawAxiosRequestHeaders,
} from "axios";

import { AxiosConverter, MASK } from "../converter";

// Runs the generated command with `curl` replaced by a shell function that prints each argument,
// proving how a real shell would split and interpret it.
const parseWithShell = (curl: string): string[] => {
  const script = `curl() { for arg in "$@"; do printf '%s\\0' "$arg"; done; }; ${curl}`;
  return execFileSync("sh", ["-c", script]).toString().split("\0").slice(0, -1);
};

describe("AxiosConverter", () => {
  describe("GET", () => {
    test("should convert a GET request", () => {
      const curl = AxiosConverter.toCurl({
        method: "get",
        url: "http://www.example.com",
        headers: { Accept: "application/json" },
      });

      expect(curl).toBe(
        "curl --location -g --request GET 'http://www.example.com' --header 'Accept: application/json'",
      );
    });

    test("should append params to the query string", () => {
      const curl = AxiosConverter.toCurl({
        url: "http://www.example.com?foo=bar",
        params: { page: 1, empty: null },
      });

      expect(curl).toBe(
        "curl --location -g --request GET 'http://www.example.com?foo=bar&page=1'",
      );
    });

    test("should read the config from an Axios error", () => {
      const config: InternalAxiosRequestConfig = {
        method: "delete",
        url: "http://www.example.com/1",
      } as InternalAxiosRequestConfig;
      const curl = AxiosConverter.toCurl({
        config: config as InternalAxiosRequestConfig,
      } as AxiosError);

      expect(curl).toBe(
        "curl --location -g --request DELETE 'http://www.example.com/1'",
      );
    });

    test("should support AxiosHeaders and skip axios header groups", () => {
      const headers = new AxiosHeaders({
        "X-Trace": "abc",
      });
      headers.common = { Accept: "x" };

      const curl = AxiosConverter.toCurl({
        url: "http://www.example.com",
        headers,
      });

      expect(curl).toBe(
        "curl --location -g --request GET 'http://www.example.com' --header 'X-Trace: abc'",
      );
    });
  });

  describe("body", () => {
    const request = {
      method: "post",
      url: "http://www.example.com",
      headers: { "Content-Type": "application/json" },
      data: {
        foo: "bar",
        password: "123mudar",
        employee: { name: "Mike", cpf: "41288055800" },
      },
    };

    test("should keep the legacy array form masking body fields only", () => {
      const curl = AxiosConverter.toCurl(request, ["password", "employee.cpf"]);

      expect(curl).toBe(
        `curl --location -g --request POST 'http://www.example.com' --header 'Content-Type: application/json' --data-raw '{"foo":"bar","password":"${MASK}","employee":{"name":"Mike","cpf":"${MASK}"}}'`,
      );
    });

    test("should mask body fields through the options object", () => {
      const curl = AxiosConverter.toCurl(request, { body: ["password"] });

      expect(curl).toContain(`"password":"${MASK}"`);
      expect(curl).toContain('"cpf":"41288055800"');
    });

    test("should mask the entire body when a non-JSON string cannot be parsed", () => {
      const curl = AxiosConverter.toCurl(
        { ...request, data: '{"password": "123", broken' },
        ["password"],
      );

      expect(curl).toContain(`--data-raw '${MASK}'`);
      expect(curl).not.toContain("123");
      expect(curl).not.toContain("password");
    });

    test("should mask multiple nested fields through the options object", () => {
      const curl = AxiosConverter.toCurl(request, {
        body: ["password", "employee.cpf"],
      });

      expect(curl).toContain(`"password":"${MASK}"`);
      expect(curl).toContain(`"cpf":"${MASK}"`);
      expect(curl).toContain('"name":"Mike"');
      expect(curl).toContain('"foo":"bar"');
      expect(curl).not.toContain("123mudar");
      expect(curl).not.toContain("41288055800");
    });

    test("should not mask body fields that are not configured", () => {
      const curl = AxiosConverter.toCurl(request, {
        body: ["password"],
      });

      expect(curl).toContain('"foo":"bar"');
      expect(curl).toContain('"cpf":"41288055800"');
      expect(curl).toContain(`"password":"${MASK}"`);
    });

    test("should mask the entire body when malformed JSON is received", () => {
      const curl = AxiosConverter.toCurl(
        {
          method: "post",
          url: "http://www.example.com",
          data: '{"token":"sensitive", invalid}',
        },
        { body: ["token"] },
      );

      expect(curl).toContain(`--data-raw '${MASK}'`);
      expect(curl).not.toContain("sensitive");
    });

    test("should not include data when the body is undefined", () => {
      const curl = AxiosConverter.toCurl({
        method: "post",
        url: "http://www.example.com",
      });

      expect(curl).not.toContain("--data-raw");
    });

    test("should preserve an empty object as a JSON body", () => {
      const curl = AxiosConverter.toCurl({
        method: "post",
        url: "http://www.example.com",
        data: {},
      });

      expect(curl).toContain("--data-raw '{}'");
    });

    test("should preserve explicitly provided data for GET requests", () => {
      const curl = AxiosConverter.toCurl({ ...request, method: "get" });

      expect(curl).toContain("--request GET");
      expect(curl).toContain("--data-raw");
      expect(curl).toContain('"foo":"bar"');
    });

    test("should represent a Buffer body as a placeholder", () => {
      const curl = AxiosConverter.toCurl({
        ...request,
        data: Buffer.from("binary"),
      });

      expect(curl).toContain("--data-raw '[Buffer]'");
    });
  });

  describe("headers", () => {
    const request = {
      url: "http://www.example.com",
      headers: {
        Authorization: "Bearer secret",
        Cookie: "session=secret",
        "X-Request-Id": "visible",
      },
    };

    test("should mask multiple headers without affecting their names", () => {
      const curl = AxiosConverter.toCurl(
        {
          url: "http://www.example.com",
          headers: {
            Authorization: "Bearer token123",
            Cookie: "session=abc",
            "X-Api-Key": "key456",
          },
        },
        {
          headers: ["authorization", "cookie", "x-api-key"],
        },
      );

      expect(curl).toContain(`Authorization: ${MASK}`);
      expect(curl).toContain(`Cookie: ${MASK}`);
      expect(curl).toContain(`X-Api-Key: ${MASK}`);

      expect(curl).not.toContain("token123");
      expect(curl).not.toContain("session=abc");
      expect(curl).not.toContain("key456");
    });

    test("should preserve unconfigured headers when masking others", () => {
      const curl = AxiosConverter.toCurl(
        {
          url: "http://www.example.com",
          headers: {
            Authorization: "secret-token",
            Accept: "application/json",
          },
        },
        {
          headers: ["authorization"],
        },
      );

      expect(curl).toContain(`Authorization: ${MASK}`);
      expect(curl).toContain("Accept: application/json");
      expect(curl).not.toContain("secret-token");
    });
    test("should mask sensitive headers by default", () => {
      const curl = AxiosConverter.toCurl(request);

      expect(curl).toContain("--header 'Authorization: ******'");
      expect(curl).toContain("--header 'Cookie: ******'");
      expect(curl).toContain("--header 'X-Request-Id: visible'");
    });

    test("should not mask headers when the list is empty", () => {
      const curl = AxiosConverter.toCurl(request, { headers: [] });

      expect(curl).toContain("--header 'Authorization: Bearer secret'");
    });

    test("should mask listed headers case-insensitively and keep the others", () => {
      const curl = AxiosConverter.toCurl(request, {
        headers: ["authorization", "COOKIE"],
      });

      expect(curl).toContain(`--header 'Authorization: ${MASK}'`);
      expect(curl).toContain(`--header 'Cookie: ${MASK}'`);
      expect(curl).toContain("--header 'X-Request-Id: visible'");
      expect(curl).not.toContain("secret");
    });
  });

  describe("query", () => {
    test("should not mask query parameters by default", () => {
      const curl = AxiosConverter.toCurl({
        url: "http://www.example.com?api_key=secret",
      });

      expect(curl).toContain("api_key=secret");
    });

    test("should preserve unmasked query parameters", () => {
      const curl = AxiosConverter.toCurl(
        {
          url: "http://www.example.com",
          params: {
            page: 2,
            limit: 20,
            search: "john",
          },
        },
        {
          query: ["token"],
        },
      );

      expect(curl).toContain("page=2");
      expect(curl).toContain("limit=20");
      expect(curl).toContain("search=john");
    });

    test("should mask query parameters case-insensitively", () => {
      const curl = AxiosConverter.toCurl(
        {
          url: "http://www.example.com?API_KEY=secret&Page=1",
        },
        {
          query: ["api_key"],
        },
      );

      expect(curl).toContain(`API_KEY=${MASK}`);
      expect(curl).toContain("Page=1");
      expect(curl).not.toContain("secret");
    });

    test("should mask listed keys from the URL and from params, keeping the rest untouched", () => {
      const curl = AxiosConverter.toCurl(
        {
          url: "http://www.example.com/a%20b?API_KEY=secret&page=1#top",
          params: { access_token: "secret", q: "a b" },
        },
        { query: ["api_key", "access_token"] },
      );

      expect(curl).toBe(
        `curl --location -g --request GET 'http://www.example.com/a%20b?API_KEY=${MASK}&page=1&access_token=${MASK}&q=a+b#top'`,
      );
    });

    test("should match encoded keys", () => {
      const curl = AxiosConverter.toCurl(
        { url: "http://www.example.com?api%5Fkey=secret" },
        { query: ["api_key"] },
      );

      expect(curl).toContain(`api%5Fkey=${MASK}`);
    });
  });

  describe("URL credentials", () => {
    test("should always mask the password in the URL", () => {
      const curl = AxiosConverter.toCurl({
        url: "https://user:p%40ss@www.example.com/path?x=1",
      });

      expect(curl).toContain(`'https://user:${MASK}@www.example.com/path?x=1'`);
    });

    test("should keep a URL without credentials untouched", () => {
      const curl = AxiosConverter.toCurl({
        url: "https://www.example.com/users/me@home",
      });

      expect(curl).toContain("'https://www.example.com/users/me@home'");
    });
  });

  describe("shell safety", () => {
    test("should escape single quotes so the shell receives the exact values", () => {
      const data = {
        name: "O'Brien",
        note: 'it\'s "quoted"  with  spaces\nand a newline',
      };

      const args = parseWithShell(
        AxiosConverter.toCurl({
          method: "post",
          url: "http://www.example.com?q=it's",
          headers: { "X-Name": "O'Brien" },
          data,
        }),
      );

      expect(args).toEqual([
        "--location",
        "-g",
        "--request",
        "POST",
        "http://www.example.com?q=it's",
        "--header",
        "X-Name: O'Brien",
        "--data-raw",
        JSON.stringify(data),
      ]);
    });

    test("should not let a value break out of the quotes and run commands", () => {
      const injection = "'; echo INJECTED; '";

      const args = parseWithShell(
        AxiosConverter.toCurl({
          method: "post",
          url: "http://www.example.com",
          data: injection,
        }),
      );

      expect(args).toContain(injection);
      expect(args).not.toContain("INJECTED");
    });
  });
});
