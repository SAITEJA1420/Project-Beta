import { Brand } from "../components/Auth";
export default function Policies() {
  return (
    <main className="utility">
      <Brand />
      <h1 className="page-title">Member information</h1>
      <section className="card" id="terms">
        <h2 className="card-title">Course access</h2>
        <p>
          Use your own account to access the courses you purchase. Your profile
          lists your purchases. For billing, cancellations or a copy of the
          current sales terms, contact Project Beta before purchasing.
        </p>
      </section>
      <section className="card" id="privacy">
        <h2 className="card-title">Your account data</h2>
        <p>
          The app uses Supabase to store your account, enrolments, progress,
          test submissions, support requests and bookings. Checkout is handled
          by Razorpay. You can edit your profile or delete your account from the
          member area.
        </p>
      </section>
      <a href="/contact">Contact Project Beta</a>
    </main>
  );
}
