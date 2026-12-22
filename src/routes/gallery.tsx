import { createFileRoute, redirect } from "@tanstack/react-router";

/**
 * The gallery presented placeholder drawings as photos taken on factory
 * visits. It is off until real photos exist; old links go to the directory.
 */
export const Route = createFileRoute("/gallery")({
  beforeLoad: () => {
    throw redirect({ to: "/directory", search: { q: "", section: "" } });
  },
});
