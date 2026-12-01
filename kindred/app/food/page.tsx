import { CategoryPage } from "@/app/discover/category-page";

export const metadata = { title: "Food" };

export default function Page({ searchParams }: PageProps<"/food">) {
  return <CategoryPage category="food" searchParams={searchParams} />;
}
