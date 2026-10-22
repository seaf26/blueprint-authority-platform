import { Button } from "@/components/ui/button";

export function LoginForm() {
  return (
    <div className="flex flex-col gap-4">
      <p className="text-muted-foreground text-sm">
        Sign-in is intentionally unavailable in this foundation. No credentials are collected, stored, or sent from this screen.
      </p>
      <Button className="w-full" disabled type="button">
        Identity contract pending
      </Button>
    </div>
  );
}
