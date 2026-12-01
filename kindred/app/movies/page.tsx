import { CategoryPage } from "@/app/discover/category-page";

export const metadata = { title: "Movies" };

export default function Page({ searchParams }: PageProps<"/movies">) {
  return <CategoryPage category="movies" searchParams={searchParams} />;
}
