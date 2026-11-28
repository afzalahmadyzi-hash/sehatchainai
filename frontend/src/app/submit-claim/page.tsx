import { redirect } from "next/navigation";

export default function SubmitClaimRedirect() {
  redirect("/hospital/claims/new");
}
