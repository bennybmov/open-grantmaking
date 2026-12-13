// Row actions for payments and reports, offered for each row's current status. The database's rules have the final
// word: the payment gate refuses to approve or pay while a releasing report is outstanding.
import { setPaymentStatus, setReportStatus } from "../_lib/actions";

function Buttons({ options, id, back, action }: { options: [string, string][]; id: string; back: string; action: (f: FormData) => Promise<void> }) {
  if (!options.length) return null;
  return (
    <div className="chips">
      {options.map(([v, label]) => (
        <form key={v} action={action}>
          <input type="hidden" name="id" value={id} /><input type="hidden" name="status" value={v} /><input type="hidden" name="back" value={back} />
          <button className="govuk-button govuk-button--secondary" style={{ marginBottom: 0 }} type="submit">{label}</button>
        </form>
      ))}
    </div>
  );
}

export function PaymentActions({ id, status, back }: { id: string; status: string; back: string }) {
  const options: [string, string][] = ["approved", "processing"].includes(status) ? [["paid", "Mark paid"]]
    : ["planned", "due", "pending_approval", "on_hold"].includes(status) ? [["approved", "Approve"], ["paid", "Mark paid"]] : [];
  return <Buttons options={options} id={id} back={back} action={setPaymentStatus} />;
}

export function ReportActions({ id, status, back }: { id: string; status: string; back: string }) {
  const options: [string, string][] = ["accepted", "waived"].includes(status) ? []
    : status === "received" ? [["accepted", "Accept"], ["changes_requested", "Request changes"]]
    : [["received", "Mark received"], ["accepted", "Accept"], ["waived", "Waive"]];
  return <Buttons options={options} id={id} back={back} action={setReportStatus} />;
}
