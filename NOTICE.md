# NOTICE

This file records the third-party resources used by PaperCrate and their copyright and license notices.

## Bundled Third-Party Code

PaperCrate does not bundle third-party JavaScript, CSS, or font files in this repository. The application code is original to this project.

## Third-Party Resources Loaded at Runtime

### KaTeX 0.16.11

- **Used for:** Rendering mathematical formulas in exam content, answers, explanations, and AI responses.
- **Source:** Loaded from `cdn.jsdelivr.net`, with `cdnjs.cloudflare.com` as a fallback. Not bundled in this repository.
- **Copyright:** Copyright (c) 2013-2020 Khan Academy and other contributors.
- **License:** The MIT License (MIT).

Full license text:

> The MIT License (MIT)
>
> Copyright (c) 2013-2020 Khan Academy and other contributors
>
> Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

### jsDelivr and cdnjs

- **Used for:** Delivering KaTeX CSS and JavaScript assets over HTTPS.
- **Source:** `cdn.jsdelivr.net` (jsDelivr) and `cdnjs.cloudflare.com` (cdnjs, operated by Cloudflare).
- **Notice:** Used as content delivery services only. No code from these services is included in this repository; their respective terms apply to the delivery service.

### GitHub Mark

- **Used for:** The header link icon pointing to the PaperCrate repository.
- **Notice:** The GitHub logo is a trademark of GitHub, Inc. It is used solely to identify the repository link.

## AI Model Services

PaperCrate connects directly from your browser to the model API endpoint you configure. Model names and API services belong to their respective providers. No model weights or provider SDKs are bundled or distributed with this project.

## User-Imported Exam Content

Exam JSON files imported by users are not part of this repository. Their copyright and licensing remain with their respective owners.
