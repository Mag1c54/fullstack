import { describe, expect, it } from 'vitest';
import { compileMjml, renderEmailTemplate } from './email-template.renderer.js';

describe('email template renderer', () => {
  it('renders Handlebars placeholders and escapes HTML by default', () => {
    const html = renderEmailTemplate('<p>Hello {{name}}, code {{code}}</p>', {
      name: '<script>alert(1)</script>',
      code: '123456',
    });

    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('123456');
    expect(html).not.toContain('<script>');
  });

  it('compiles MJML source into responsive HTML', async () => {
    const html = await compileMjml(
      '<mjml><mj-body><mj-section><mj-column><mj-text>Hello {{name}}</mj-text></mj-column></mj-section></mj-body></mjml>',
    );

    expect(html).toContain('Hello {{name}}');
    expect(html).toContain('<html');
  });
});
