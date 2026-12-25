import { describe, expect, test } from "bun:test";
import { convertMarkdownToHtml } from "../src/formatting";

describe("code reaches the chat unchanged", () => {
  // $$, $&, $' and $` are replacement patterns of String.replace().
  test.each(["kill $$", "echo $&", "grep 'error$' app.log", "a$`b", "$1 $2"])(
    "code block: %s",
    (code) => {
      const escaped = Bun.escapeHTML(code).replaceAll("&#x27;", "'");
      expect(convertMarkdownToHtml(`Run:\n\`\`\`bash\n${code}\n\`\`\`\nDone.`)).toBe(
        `Run:\n<pre>${escaped}\n</pre>\nDone.`
      );
    }
  );

  test.each(["kill $$", "echo $&", "grep 'error$' app.log", "MAX_RETRY_COUNT"])(
    "inline code: %s",
    (code) => {
      const escaped = Bun.escapeHTML(code).replaceAll("&#x27;", "'");
      expect(convertMarkdownToHtml(`Run \`${code}\` now.`)).toBe(
        `Run <code>${escaped}</code> now.`
      );
    }
  );
});

describe("names with underscores keep them", () => {
  test.each([
    "Set MAX_RETRY_COUNT in my_config_file.py",
    "größe_in_metern",
    "my__double__name",
    "Edit __init__.py and __main__",
    "Look in /srv/_cache_/data and src/_private_",
    "Open _config_.yml",
    "See https://example.com/_next_/a_b_c",
    "a _ b _ c",
  ])("%s", (text) => {
    expect(convertMarkdownToHtml(text)).toBe(text);
  });
});

test("a link target is not formatted", () => {
  expect(
    convertMarkdownToHtml("[Docs](https://example.com/a_b_c?x=__y__&z=*1*)")
  ).toBe('<a href="https://example.com/a_b_c?x=__y__&amp;z=*1*">Docs</a>');
});

describe("emphasis still works", () => {
  test.each([
    ["_wichtig_", "<i>wichtig</i>"],
    ["Das ist _sehr wichtig_.", "Das ist <i>sehr wichtig</i>."],
    ['(_kursiv_) "_kursiv_"', "(<i>kursiv</i>) &quot;<i>kursiv</i>&quot;"],
    ["__Achtung:__ Text", "<b>Achtung:</b> Text"],
    ["__zwei Wörter__", "<b>zwei Wörter</b>"],
    ["**_beides_**", "<b><i>beides</i></b>"],
    ["_[Docs](https://example.com/a_b)_", '<i><a href="https://example.com/a_b">Docs</a></i>'],
    ["[**Docs**](https://example.com)", '<a href="https://example.com"><b>Docs</b></a>'],
  ])("%s", (markdown, html) => {
    expect(convertMarkdownToHtml(markdown)).toBe(html);
  });
});
