import jsPDF from "jspdf";
import html2canvas from "html2canvas";

const createModernColorReplacer = (document: Document) => {
  const colorCanvas = document.createElement("canvas");
  const context = colorCanvas.getContext("2d");
  if (!context) throw new Error("Browser tidak dapat menyiapkan konversi warna PDF.");

  const convertedColors = new Map<string, string>();
  return (value: string) => value.replace(/(?:oklch|oklab)\([^()]*\)/gi, (color) => {
    const cachedColor = convertedColors.get(color);
    if (cachedColor) return cachedColor;

    context.clearRect(0, 0, 1, 1);
    context.fillStyle = color;
    context.fillRect(0, 0, 1, 1);
    const [red, green, blue, alpha] = context.getImageData(0, 0, 1, 1).data;
    const convertedColor = alpha === 255
      ? `rgb(${red}, ${green}, ${blue})`
      : `rgba(${red}, ${green}, ${blue}, ${Number((alpha / 255).toFixed(3))})`;
    convertedColors.set(color, convertedColor);
    return convertedColor;
  });
};

export interface PDFExportOptions {
  fileName?: string;
  orientation?: "portrait" | "landscape";
  format?: "a4" | "a5" | "letter";
  forceSinglePage?: boolean;
}

/**
 * Generates and triggers download of a Smart 1-Page PDF from a DOM element
 */
export async function generatePdfFromElement(
  element: HTMLElement,
  options: PDFExportOptions = {}
): Promise<void> {
  const {
    fileName = "dokumen-lala-dentist.pdf",
    orientation = "portrait",
    format = "a4",
    forceSinglePage = true
  } = options;

  try {
    const canvas = await html2canvas(element, {
      scale: 2.5, // High resolution crisp rendering
      useCORS: true,
      logging: false,
      backgroundColor: "#ffffff",
      onclone: (clonedDocument) => {
        const replaceModernColors = createModernColorReplacer(clonedDocument);
        const exportRoot = element.id
          ? clonedDocument.getElementById(element.id)
          : clonedDocument.body;
        if (!exportRoot) throw new Error("Konten dokumen tidak ditemukan untuk dibuat PDF.");
        const clonedWindow = clonedDocument.defaultView;
        if (!clonedWindow) throw new Error("Dokumen PDF hasil kloning tidak dapat diakses.");

        const clonedElements = new Set<Element>([
          clonedDocument.documentElement,
          clonedDocument.body
        ]);
        for (let ancestor = exportRoot.parentElement; ancestor; ancestor = ancestor.parentElement) {
          clonedElements.add(ancestor);
        }
        clonedElements.add(exportRoot);
        for (const descendant of Array.from(exportRoot.querySelectorAll("*"))) {
          clonedElements.add(descendant);
        }

        for (const clonedElement of clonedElements) {
          const computedStyle = clonedWindow.getComputedStyle(clonedElement);
          const unsupportedColors: Array<[string, string]> = [];
          for (let index = 0; index < computedStyle.length; index += 1) {
            const property = computedStyle.item(index);
            const value = computedStyle.getPropertyValue(property);
            if (/(?:oklch|oklab)\(/i.test(value)) unsupportedColors.push([property, value]);
          }
          if (unsupportedColors.length > 0) {
            const inlineStyle = clonedElement.getAttribute("style") || "";
            const normalizedStyles = unsupportedColors
              .map(([property, value]) => `${property}: ${replaceModernColors(value)} !important;`)
              .join(" ");
            clonedElement.setAttribute("style", `${inlineStyle}; ${normalizedStyles}`);
          }
        }
      }
    });

    const imgData = canvas.toDataURL("image/png");
    const pdf = new jsPDF({
      orientation,
      unit: "mm",
      format
    });

    const pdfWidth = pdf.internal.pageSize.getWidth();
    const pdfHeight = pdf.internal.pageSize.getHeight();

    const marginX = 8;
    const marginY = 8;
    const printableWidth = pdfWidth - marginX * 2;
    const printableHeight = pdfHeight - marginY * 2;

    const canvasRatio = canvas.width / canvas.height;

    if (forceSinglePage) {
      // Smart 1-Page Auto-Fitting: Scaled precisely to fit on exactly 1 page with no cutoff
      let imgWidth = printableWidth;
      let imgHeight = imgWidth / canvasRatio;

      if (imgHeight > printableHeight) {
        imgHeight = printableHeight;
        imgWidth = imgHeight * canvasRatio;
      }

      // Center horizontally and vertically within printable margins
      const posX = marginX + (printableWidth - imgWidth) / 2;
      const posY = marginY;

      pdf.addImage(imgData, "PNG", posX, posY, imgWidth, imgHeight, undefined, "FAST");
    } else {
      // Multi-page slicing fallback if needed
      const imgWidth = printableWidth;
      const imgHeight = (canvas.height * imgWidth) / canvas.width;
      let heightLeft = imgHeight;
      let position = marginY;

      pdf.addImage(imgData, "PNG", marginX, position, imgWidth, imgHeight, undefined, "FAST");
      heightLeft -= printableHeight;

      while (heightLeft > 0) {
        position = heightLeft - imgHeight + marginY;
        pdf.addPage();
        pdf.addImage(imgData, "PNG", marginX, position, imgWidth, imgHeight, undefined, "FAST");
        heightLeft -= printableHeight;
      }
    }

    pdf.save(fileName.endsWith(".pdf") ? fileName : `${fileName}.pdf`);
  } catch (err) {
    console.error("Gagal membuat file PDF:", err);
    throw new Error("Gagal mengunduh PDF: " + (err instanceof Error ? err.message : String(err)));
  }
}
