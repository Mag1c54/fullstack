declare module 'pdfmake' {
  const pdfmake: {
    addFonts: (fonts: unknown) => void;
    createPdf: (definition: unknown) => { getBuffer: () => Promise<Buffer> };
    setUrlAccessPolicy?: (callback: (url: string) => boolean) => void;
    setLocalAccessPolicy?: (
      callback: (path: string, file?: unknown) => boolean,
    ) => void;
  };
  export default pdfmake;
}

declare module 'pdfmake/fonts/Roboto.js' {
  const fonts: unknown;
  export default fonts;
}
