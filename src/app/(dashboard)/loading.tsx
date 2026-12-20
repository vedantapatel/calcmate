export default function DashboardLoading() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="space-y-2">
        <div className="h-8 w-64 rounded-xl bg-[#EAE3D9]" />
        <div className="h-4 w-96 rounded-lg bg-[#F3EFE9]" />
      </div>
      <div className="h-80 rounded-2xl border border-[#E7E2DA] bg-white p-6" />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-28 rounded-2xl border border-[#E7E2DA] bg-white p-5" />
        ))}
      </div>
    </div>
  );
}
