import { CategoryPage } from "@/app/discover/category-page";

export const metadata = { title: "Songs" };

export default function Page({ searchParams }: PageProps<"/songs">) {
  return <CategoryPage category="songs" searchParams={searchParams} />;
}
