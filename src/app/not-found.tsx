import Link from "next/link";

export default function NotFound() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-black text-white p-4">
      <h1 className="text-4xl font-bold mb-2">404</h1>
      <p className="text-zinc-400 mb-6">Sector Not Found</p>
      <Link
        href="/"
        className="px-4 py-2 bg-purple-600 hover:bg-purple-500 text-white rounded-xl border border-purple-400/30 transition"
      >
        Return to Flight Deck
      </Link>
    </div>
  );
}
