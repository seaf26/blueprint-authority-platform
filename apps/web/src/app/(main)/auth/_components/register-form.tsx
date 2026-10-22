import { Button } from "@/components/ui/button";

export function RegisterForm() {
  return (
    <div className="flex flex-col gap-4">
      <p className="text-muted-foreground text-sm">
        Account creation is not implemented. Identity, session, and project-grant contracts must be accepted first.
      </p>
      <Button className="w-full" disabled type="button">
        Account workflow pending
      </Button>
    </div>
  );
}
