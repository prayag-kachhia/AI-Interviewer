import React from 'react';
import { Link } from 'react-router';
import { ArrowLeft, FileQuestion } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { useAuth } from '../../context/AuthContext';

export const NotFound: React.FC = () => {
  const { user } = useAuth();
  const primaryHref = user ? '/dashboard' : '/';
  const primaryLabel = user ? 'Go to Dashboard' : 'Back to Home';

  return (
    <main className="mx-auto flex min-h-screen max-w-lg items-center justify-center px-4 pt-28 pb-16">
      <Card className="w-full text-center">
        <CardHeader className="justify-items-center gap-3">
          <span
            className="grid size-12 place-items-center rounded-(--r-pill) bg-secondary text-brand"
            aria-hidden="true"
          >
            <FileQuestion className="size-6" />
          </span>
          <p className="label text-xs text-muted-foreground">Error 404</p>
          <CardTitle as="h1" className="text-3xl">
            404 — Page Not Found
          </CardTitle>
          <CardDescription>
            The page you requested does not exist or may have been moved.
          </CardDescription>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          Check the web address for typos, or head back to a valid page below.
        </CardContent>
        <CardFooter className="flex-wrap justify-center gap-3">
          <Button asChild>
            <Link to={primaryHref}>
              <ArrowLeft aria-hidden="true" />
              <span>{primaryLabel}</span>
            </Link>
          </Button>
          {user && (
            <Button asChild variant="outline">
              <Link to="/">Back to Home</Link>
            </Button>
          )}
        </CardFooter>
      </Card>
    </main>
  );
};
