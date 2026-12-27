import React from "react";
import { NavLink } from "react-router-dom";
import {
  Building2,
  Clock3,
  Network,
  X,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { useCompany } from "context/CompanyContext";

function Sidebar({ isOpen, onClose }) {
  const { recentCompanies } = useCompany();

  return (
    <>
      {isOpen && (
        <button
          aria-label="Close navigation"
          className="app-navigation-backdrop fixed inset-0 z-40 bg-[#2b251a]/45 backdrop-blur-sm lg:hidden"
          onClick={onClose}
        />
      )}

      <aside
        className={`app-sidebar fixed inset-y-0 left-0 z-50 flex w-[17rem] flex-col border-r border-[#4a3f2d] bg-[#2b251a] text-[#fff9e8] transition-transform duration-200 lg:z-20 lg:translate-x-0 ${
          isOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-[#fff9e8]/12 px-5">
          <NavLink className="flex items-center gap-3" onClick={onClose} to="/index">
            <span className="flex size-9 items-center justify-center rounded-xl bg-[#ffb010] text-[#2b251a] shadow-lg shadow-[#ffb010]/25">
              <Network className="size-4" />
            </span>
            <span>
              <span className="block text-base font-semibold tracking-tight text-[#fff9e8]">888台灣的公司關係網</span>
              <span className="block text-base text-[#e6d2a3]">Entity explorer</span>
            </span>
          </NavLink>
          <Button
            aria-label="Close navigation"
            className="text-[#e6d2a3] hover:bg-white/10 hover:text-[#fff9e8] lg:hidden"
            onClick={onClose}
            size="icon"
            variant="ghost"
          >
            <X />
          </Button>
        </div>

        <div className="flex-1 overflow-y-auto px-3 py-5">
          {recentCompanies.length > 0 && (
            <div>
              <div className="mb-2 flex items-center gap-2 px-3 text-base font-semibold uppercase tracking-[0.18em] text-[#ddc58b]/85">
                <Clock3 className="size-3" /> Recent
              </div>
              <div className="space-y-1">
                {recentCompanies.map((entry) => (
                  <NavLink
                    className="flex items-center gap-2 rounded-lg px-3 py-2 text-base text-[#f3e6c5]/85 transition hover:bg-[#fff9e8]/10 hover:text-[#fff9e8]"
                    key={entry.name}
                    onClick={onClose}
                    to={`/graph?company=${encodeURIComponent(entry.name)}`}
                  >
                    <Building2 className="size-3.5 shrink-0 text-[#ffb010]" />
                    <span className="min-w-0 flex-1 truncate">{entry.name}</span>
                    {entry.id && <span className="font-mono text-base text-[#ddc58b]/75">{entry.id}</span>}
                  </NavLink>
                ))}
              </div>
            </div>
          )}
        </div>

      </aside>
    </>
  );
}

export default Sidebar;
