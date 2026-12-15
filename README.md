# Convert Axios to cURL

A lightweight TypeScript utility that converts Axios requests and errors into executable cURL commands for debugging, logging, and troubleshooting.

[![npm version](https://badge.fury.io/js/nestjs-convert-to-curl.svg)](https://www.npmjs.com/package/nestjs-convert-to-curl)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

## Installation

```bash
npm install nestjs-convert-to-curl
```

## Features

- 🔄 Convert Axios request configurations and errors into cURL commands.
- 🔒 Selectively mask sensitive body fields, headers, and query parameters.
- 🐚 POSIX shell-safe quoting and escaping.
- 📝 Support for HTTP methods such as GET, POST, PUT, PATCH, and DELETE.
- 🔍 Support for URL query strings and Axios `params`.
- 💾 Handle JSON, string, and Buffer request bodies.
- 🎯 Work directly with Axios errors or request configurations.
- 🔐 Automatically mask passwords embedded in URL credentials.

## Usage

### Basic example

The simplest way to use the converter is to pass an Axios error directly to `toCurl()`.

```ts
import axios from 'axios';
import { AxiosConverter } from 'nestjs-convert-to-curl';

try {
  await axios.post('https://api.example.com/users', {
    name: 'John Doe',
    email: 'john@example.com',
  });
} catch (error) {
  console.log(AxiosConverter.toCurl(error));
}
```

**Output:**

```bash
curl --location -g --request POST 'https://api.example.com/users' --header 'Content-Type: application/json' --data-raw '{"name":"John Doe","email":"john@example.com"}'
```

### Masking sensitive data

By default, body fields, headers, and query parameters are not masked. You can explicitly define which values should be anonymized.

```ts
try {
  await axios.post(
    'https://api.example.com/auth?api_key=my-key',
    { username: 'johndoe', password: 'secret123' },
    { headers: { Authorization: 'Bearer token123' } },
  );
} catch (error) {
  console.log(
    AxiosConverter.toCurl(error, {
      body: ['password'],
      headers: ['authorization'],
      query: ['api_key'],
    }),
  );
}
```

**Output:**

```bash
curl --location -g --request POST 'https://api.example.com/auth?api_key=******' --header 'Authorization: ******' --data-raw '{"username":"johndoe","password":"******"}'
```

#### Masking options

The second argument accepts an `AnonymizeOptions` object with three optional properties:

| Option | Description |
|---|---|
| `body` | Body fields to mask. Supports dot notation for nested properties. |
| `headers` | Header names to mask. Matching is case-insensitive. |
| `query` | Query parameter names to mask, both in the URL and in Axios `params`. Matching is case-insensitive. |

For example, nested body properties can be masked using dot notation:

```ts
AxiosConverter.toCurl(error, {
  body: ['password', 'credentials.ssn'],
});
```

The legacy array syntax is also supported and masks body fields only:

```ts
AxiosConverter.toCurl(error, ['password', 'credentials.ssn']);
```

**URL credentials are always masked.** For example, a password in `https://user:password@host` is replaced automatically, regardless of the masking options.

### Shell-safe output

Generated commands use single-quoted arguments with POSIX shell escaping.

This ensures that values containing special characters, single quotes, spaces, or newlines are preserved correctly when the command is executed in a compatible shell.

For example, a value such as `O'Brien` is escaped without breaking the surrounding quotes or allowing shell command injection through that value.

### Using with Axios config

You don't need an Axios error to generate a cURL command. You can also pass an Axios request configuration directly.

```ts
import { AxiosConverter } from 'nestjs-convert-to-curl';

const config = {
  method: 'GET',
  url: 'https://api.example.com/users',
  params: { page: 1, limit: 10 },
  headers: { Accept: 'application/json' },
};

console.log(AxiosConverter.toCurl(config));
```

**Output:**

```bash
curl --location -g --request GET 'https://api.example.com/users?page=1&limit=10' --header 'Accept: application/json'
```

## API Reference

### `AxiosConverter.toCurl(request, anonymize?)`

Converts an Axios request configuration or error into a cURL command.

**Parameters**

| Parameter | Type | Required | Description |
|---|---|---|---|
| `request` | Axios error or request config | Yes | The Axios request or error to convert. |
| `anonymize` | `AnonymizeOptions` or `string[]` | No | Defines which body fields, headers, and query parameters should be masked. |

**AnonymizeOptions**

```ts
type AnonymizeOptions = {
  body?: string[];
  headers?: string[];
  query?: string[];
}
```

**Returns**

`string` — The generated cURL command.

## Use Cases

- 🐛 **Debugging:** Quickly reproduce failed API requests using cURL.
- 📊 **Logging:** Include readable request commands in application logs.
- 🔍 **Monitoring:** Capture request details for troubleshooting.
- 📝 **Documentation:** Generate cURL examples directly from Axios configurations.
- 🧪 **Testing:** Share reproducible API requests with your team.

## Contributing

Contributions, bug reports, and feature requests are welcome!

Feel free to open an issue or submit a pull request.

## Contributors

<a href="https://github.com/mikemajesty">
  <img alt="mikemajesty" src="https://avatars1.githubusercontent.com/u/11630212?s=460&v=4&s=117" width="117">
</a>

## License

This project is licensed under the [MIT License](https://opensource.org/licenses/MIT).