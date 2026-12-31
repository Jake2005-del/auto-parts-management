"use client";

type PrintFormat = "a4" | "receipt";

export function InvoicePrintControls() {
  function printInvoice(format: PrintFormat) {
    document.documentElement.dataset.invoicePrintFormat = format;
    const resetPrintFormat = () => {
      delete document.documentElement.dataset.invoicePrintFormat;
    };

    window.addEventListener("afterprint", resetPrintFormat, { once: true });
    window.print();
  }

  return (
    <div className="invoice-print-buttons">
      <button
        className="button"
        onClick={() => printInvoice("a4")}
        type="button"
      >
        Print A4 invoice
      </button>
      <button
        className="button button-secondary"
        onClick={() => printInvoice("receipt")}
        type="button"
      >
        Print 80mm receipt
      </button>
    </div>
  );
}
