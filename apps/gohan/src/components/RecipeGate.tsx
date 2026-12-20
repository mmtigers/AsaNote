"use client";

import type { ReactNode } from "react";
import { Skeleton, SkeletonGroup } from "@note/core/platform/components/Skeleton";
import { AppHeader } from "@/components/AppHeader";
import { BackButton } from "@note/core/platform/components/BackHeader";
import { ActionError } from "@note/core/platform/components/FormError";
import { SignInPrompt } from "@/components/SignInPrompt";
import type { Recipe } from "@/lib/recipes";
import type { Cookbook } from "@/lib/useCookbook";

/** レシピの画面の共通の外枠(読み込み中・未ログイン・見つからない)。 */
export function RecipeGate({ book, recipe, children }: { book: Cookbook; recipe: Recipe | undefined; children: (recipe: Recipe) => ReactNode }) {
  if (book.loading || !book.signedIn || !recipe) {
    return (
      <>
        <AppHeader />
        <main className="mx-auto flex max-w-md flex-col gap-3 px-4 pt-4">
          {book.loading ? (
            <SkeletonGroup>
              <Skeleton className="h-96 w-full rounded-2xl" />
            </SkeletonGroup>
          ) : !book.signedIn ? (
            <SignInPrompt message="レシピを見るには、ログインしてください。" />
          ) : (
            <>
              <ActionError message={book.error} />
              <p className="rounded-2xl bg-[var(--surface-2)] px-4 py-6 text-center text-sm text-[var(--sub)]">
                このレシピは見つかりませんでした。消されたか、見られなくなった可能性があります。
              </p>
              <BackButton href="/" label="← 図鑑" />
            </>
          )}
        </main>
      </>
    );
  }
  return <>{children(recipe)}</>;
}
