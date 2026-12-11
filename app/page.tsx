import React from 'react';
import Link from 'next/link';
import { Shield, Lock, ArrowRight, ArrowLeft, ChevronRight } from 'lucide-react';

export default function CyberKavachLanding() {
  return (
    // Main Wrapper with dark background and hidden overflow to contain glows
    <div className="relative min-h-screen bg-[#070b14] text-white overflow-hidden font-sans">
      
      {/* --- Ambient Background Glows --- */}
      <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-cyan-600/20 rounded-full blur-[120px] pointer-events-none"></div>
      <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-purple-600/20 rounded-full blur-[120px] pointer-events-none"></div>

      {/* --- Floating Abstract Shapes (Mimicking the 3D cubes/spheres) --- */}
      <div className="absolute top-32 right-[10%] w-12 h-12 bg-gradient-to-br from-purple-400 to-purple-600 rounded-xl rotate-12 blur-[1px] opacity-80 animate-pulse"></div>
      <div className="absolute bottom-40 right-[40%] w-8 h-8 bg-gradient-to-br from-cyan-400 to-cyan-600 rounded-lg -rotate-12 blur-[2px] opacity-60"></div>
      <div className="absolute top-1/2 left-[5%] w-16 h-16 bg-gradient-to-br from-purple-500 to-indigo-600 rounded-xl rotate-45 blur-[2px] opacity-50"></div>

      <div className="max-w-7xl mx-auto px-6 lg:px-12 relative z-10 flex flex-col min-h-screen">
        

        {/* --- Main Hero Section --- */}
        <main className="flex-1 grid grid-cols-1 lg:grid-cols-2 gap-12 items-center mt-12 lg:mt-0">
          
          {/* Left Column: Text Content */}
          <div className="flex flex-col gap-6 relative z-20">
            <h1 className="text-5xl lg:text-7xl font-extrabold leading-tight tracking-tight">
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 to-blue-500">
                Intelligent
              </span>
              <br />
              Cyber Defense
            </h1>
            
            <p className="text-slate-400 text-lg leading-relaxed max-w-md">
              Our AI-powered platform detects, analyzes, and explains modern cyber threats. Protect yourself against deepfakes, phishing, and AI-generated scams with a digital shield.
            </p>

            {/* CTA Buttons */}
            <div className="flex items-center gap-6 mt-4">
              <Link href="/signup" className="px-8 py-3 bg-cyan-500 hover:bg-cyan-400 text-[#070b14] font-bold rounded-md shadow-[0_0_20px_rgba(6,182,212,0.4)] transition-all">
                Get Started
              </Link>
              <Link href="/login" className="flex items-center gap-2 text-sm font-semibold hover:text-cyan-400 transition-colors">
                Learn more <ChevronRight className="w-4 h-4" />
              </Link>
            </div>

            {/* Navigation Arrows (Decorative based on image) */}
            <div className="flex gap-4 mt-8">
              <button className="w-10 h-10 rounded-full bg-white text-black flex items-center justify-center hover:bg-slate-200 transition-colors">
                <ArrowLeft className="w-5 h-5" />
              </button>
              <button className="w-10 h-10 rounded-full border border-slate-600 flex items-center justify-center hover:border-cyan-400 hover:text-cyan-400 transition-colors">
                <ArrowRight className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Right Column: Abstract Cyber Graphic */}
          <div className="relative hidden h-[400px] w-full items-center justify-center pointer-events-none md:flex lg:h-[500px]">
            {/* Connecting lines */}
            <svg className="absolute w-full h-full text-cyan-900/40" preserveAspectRatio="none">
              <path d="M50,250 L150,150 L350,250 L250,350 Z" fill="none" stroke="currentColor" strokeWidth="2" />
              <path d="M350,250 L450,180" fill="none" stroke="currentColor" strokeWidth="2" />
            </svg>

            {/* Central Node (Lock) */}
            <div className="absolute z-20 top-1/3 left-1/3 transform -translate-x-1/2 -translate-y-1/2">
               <div className="w-20 h-24 bg-gradient-to-b from-purple-500 to-indigo-700 rounded-xl shadow-[0_0_40px_rgba(168,85,247,0.5)] flex items-center justify-center border border-purple-400/50">
                  <Lock className="w-8 h-8 text-white" />
               </div>
               {/* Base platform */}
               <div className="w-24 h-8 bg-cyan-900/50 rounded-full mx-auto mt-4 blur-sm transform scale-x-150"></div>
            </div>

            {/* Right Node */}
            <div className="absolute z-10 top-1/2 right-1/4 transform translate-x-1/4 -translate-y-1/2">
               <div className="w-16 h-12 bg-cyan-950 border border-cyan-500/50 rounded-lg shadow-[0_0_20px_rgba(6,182,212,0.3)] flex items-center justify-center">
                  <div className="w-10 h-6 bg-cyan-500/20 rounded-md"></div>
               </div>
               <div className="w-20 h-6 bg-cyan-900/50 rounded-full mx-auto mt-6 blur-sm transform scale-x-150"></div>
            </div>

            {/* Bottom Node */}
            <div className="absolute z-10 bottom-1/4 left-1/2 transform -translate-x-1/2 translate-y-1/4">
               <div className="w-16 h-12 bg-cyan-950 border border-cyan-500/50 rounded-lg shadow-[0_0_20px_rgba(6,182,212,0.3)] flex items-center justify-center">
                  <div className="w-10 h-6 bg-cyan-500/20 rounded-md"></div>
               </div>
               <div className="w-20 h-6 bg-cyan-900/50 rounded-full mx-auto mt-6 blur-sm transform scale-x-150"></div>
            </div>
          </div>
        </main>

        {/* --- Bottom Info Card (Glassmorphism) --- */}
        <div className="mt-12 lg:mt-0 lg:absolute lg:bottom-10 lg:left-1/2 lg:transform lg:-translate-x-1/2 w-full max-w-4xl z-30 px-6 lg:px-0">
          <div className="bg-slate-900/60 backdrop-blur-xl border border-slate-700/50 rounded-2xl p-6 flex flex-col md:flex-row items-center gap-6 shadow-2xl">
            
            {/* Glowing Shield Icon */}
            <div className="flex-shrink-0 w-20 h-20 rounded-2xl bg-gradient-to-br from-purple-600 to-indigo-800 p-[2px] shadow-[0_0_30px_rgba(168,85,247,0.4)]">
              <div className="w-full h-full bg-slate-950 rounded-[14px] flex items-center justify-center overflow-hidden relative">
                <div className="absolute inset-0 bg-gradient-to-t from-purple-600/40 to-transparent"></div>
                <Shield className="w-10 h-10 text-purple-400 relative z-10 fill-purple-900/50" />
              </div>
            </div>

            {/* Text Content */}
            <div className="flex-1 text-center md:text-left">
              <p className="text-slate-300 text-sm leading-relaxed mb-3">
                CyberKavach acts as a digital shield that protects users by automatically identifying suspicious content, explaining the threat behind deepfakes or scams, and recommending safe actions.
              </p>
              <button className="flex items-center justify-center md:justify-start gap-2 text-cyan-400 font-semibold text-sm hover:text-cyan-300 transition-colors">
                Learn more <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

      </div>
    </div>
  );
}