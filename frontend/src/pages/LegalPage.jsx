import { Link, useLocation } from "react-router-dom";

const PAGES = {
  "/privacy": {
    title: "Privacy Policy",
    intro: "NexServe connects customers with verified local workers inside a defined service area. This policy explains what we collect and why.",
    sections: [
      ["Information we collect", "Account details (name, email, phone), booking details, the service location detected from your device or map pin, job chat messages, support tickets, and payment records for cash or UPI-direct payments. Workers also provide identity documents for verification."],
      ["Location", "Customer location is detected to check whether service is available in your area and to guide the assigned worker. Worker live location is shared only while a job is active (accepted until work starts) and stops after that."],
      ["Documents", "Worker identity documents are stored privately and are visible only to the worker and NexServe admin for verification. They are not shown publicly."],
      ["Chat and support", "Job chat is visible to the customer, the assigned worker, and NexServe admin for dispute resolution. Support tickets are visible to you and admin."],
      ["Payments", "NexServe does not take card payments. Customers pay workers directly by cash or UPI; we record the amount, commission and confirmation status in our ledger. Never share your OTP, PIN or password with anyone."],
      ["Notifications", "We send in-app notifications for job updates. Web push is optional and only enabled if you allow it on your device; you can turn it off any time."],
      ["Your choices", "You can update your profile, turn off push alerts, and raise a support ticket to ask about your data."],
    ],
  },
  "/terms": {
    title: "Terms of Service",
    intro: "By using NexServe you agree to these terms. NexServe is a marketplace that connects customers with independent local workers.",
    sections: [
      ["Service area", "Bookings are accepted only inside the NexServe service area shown on the map. Workers outside the service area do not receive orders."],
      ["Booking and OTP", "When a worker is assigned, share the job OTP only with that worker when they arrive. The OTP starts the job."],
      ["Pricing", "The app shows an estimated price range. The worker confirms the final price after inspecting the job, before work is completed."],
      ["Payments and commission", "Customers pay the worker directly by cash or UPI and mark the payment in the app. The worker confirms receipt. NexServe records a commission on completed jobs, which the worker settles with NexServe as shown in the earnings ledger."],
      ["Worker verification", "Workers must complete identity verification before receiving jobs. Verification does not make a worker an employee of NexServe."],
      ["Conduct", "Customers and workers must behave respectfully, use in-app chat for job communication, and not misuse OTPs, payments or ratings. Accounts may be blocked for fraud or abuse."],
      ["Support", "Raise a support ticket in the app for payment, quality or behaviour issues. Admin may review job chat and ledger records to resolve disputes."],
    ],
  },
  "/refund-policy": {
    title: "Refund & Cancellation Policy",
    intro: "Payments on NexServe are cash or UPI paid directly to the worker, so refunds are handled manually with admin support.",
    sections: [
      ["Cancelling a booking", "You can cancel free of charge before the worker arrives. If you cancel after the worker has arrived, a visiting charge may apply if one is shown in the app at booking time."],
      ["Worker cancellation", "If the assigned worker cancels or does not arrive, you can book again or raise a support ticket. No payment is due for work that did not start."],
      ["Payment disputes", "Only mark a payment as paid after you have actually paid. If the worker says the payment was not received, the job is marked disputed and admin reviews the ledger and chat before deciding."],
      ["Refunds", "Where a refund is approved, it is returned by the worker or settled through NexServe admin and recorded in the ledger. Keep your UPI transaction proof until the job is closed."],
      ["Quality issues", "Raise a support ticket with photos or details as soon as possible. Depending on the case, NexServe may arrange a revisit, a partial refund, or another fair resolution."],
    ],
  },
};

export default function LegalPage() {
  const { pathname } = useLocation();
  const page = PAGES[pathname] || PAGES["/privacy"];
  return (
    <main className="nx-legal">
      <header className="nx-legal-head">
        <Link to="/" className="nx-legal-brand"><span>N</span> NexServe</Link>
        <nav aria-label="Legal pages">
          <Link to="/privacy">Privacy</Link>
          <Link to="/terms">Terms</Link>
          <Link to="/refund-policy">Refunds</Link>
        </nav>
      </header>
      <article className="nx-legal-card">
        <h1>{page.title}</h1>
        <p className="nx-legal-intro">{page.intro}</p>
        {page.sections.map(([heading, body]) => (
          <section key={heading}>
            <h2>{heading}</h2>
            <p>{body}</p>
          </section>
        ))}
        <p className="nx-legal-note">Questions? Open Support in the app after logging in, or email support@nexserve.local.</p>
      </article>
    </main>
  );
}
