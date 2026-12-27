import Handlebars from 'handlebars';
import mjml2html from 'mjml';

export async function compileMjml(source: string): Promise<string> {
  const result = await mjml2html(source, { validationLevel: 'soft' });
  return result.html;
}

export function renderEmailTemplate(
  source: string,
  context: Record<string, unknown>,
): string {
  const template = Handlebars.compile(source, { noEscape: false });
  return template(context);
}
