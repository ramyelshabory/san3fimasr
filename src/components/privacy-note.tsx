import { Link } from "@tanstack/react-router";

/** Goes right above a submit button that sends personal data. */
export function PrivacyNote({ action }: { action: string }) {
  return (
    <p className="text-xs leading-6 text-muted">
      {action} بيعني موافقتك على{" "}
      <Link to="/privacy" className="font-bold text-primary underline">سياسة الخصوصية</Link>.
    </p>
  );
}
