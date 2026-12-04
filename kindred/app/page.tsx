import Image from "next/image";
import Link from "next/link";
import { categories } from "@/lib/providers/types";
import { Navigation, sections } from "./discover/navigation";

export default function Home() {
  return (
    <>
      <Navigation />
      <main id="main-content" className="site-shell home-main">
        <section className="home-hero" aria-labelledby="home-title">
          <div className="hero-copy">
            <h1 id="home-title">Good taste <em>looks familiar.</em></h1>
            <p>Find movies, meals, and music you’ll love with picks from people who like what you like.</p>
            <Link href="/taste-matches" className="button button-primary">Find your taste matches <span aria-hidden="true" className="ml-2">→</span></Link>
          </div>
          <figure className="hero-art">
            <Image src="/kindred-pointing.webp" alt="Three Spider-Men point at each other in the Spider-Man pointing meme."
              width={800} height={735} sizes="(max-width: 530px) 85vw, (max-width: 700px) 450px, (max-width: 1050px) 43vw, 448px" preload />
          </figure>
        </section>
        <section className="mt-9 space-y-4" aria-labelledby="browse">
          <h2 id="browse" className="category-heading">What are you into?</h2>
          <div className="category-grid">
            {categories.map(category => {
              const section = sections[category];
              return (
                <Link key={category} href={`/${category}`} prefetch={false} className={`category-card category-${category}`}>
                  <span className="category-symbol" aria-hidden="true">{section.mark}</span>
                  <span className="category-arrow" aria-hidden="true">↗</span>
                  <h3>{section.title}</h3>
                  <p>{section.description}</p>
                </Link>
              );
            })}
          </div>
        </section>
      </main>
    </>
  );
}
