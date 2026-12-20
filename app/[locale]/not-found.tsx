'use client';
import { Button } from '@/components/ui/button';
import { APP_NAME } from '@/lib/constants';
import Image from 'next/image';
import Link from 'next/link';

// UI v2: come la 404 di Airbnb, pagina bianca, testo a sinistra, una sola azione.
const NotFoundPage = () => {
  return (
    <div className='flex min-h-screen flex-col bg-white'>
      <div className='px-6 pt-6 sm:px-10'>
        <Image
          src='/images/nav/logo-reglo-tight.png'
          width={30}
          height={30}
          alt={`${APP_NAME} logo`}
          priority={true}
          className='select-none object-contain'
        />
      </div>
      <div className='mx-auto flex w-full max-w-[640px] flex-1 flex-col justify-center px-6 pb-24'>
        <h1 className='text-[32px] font-semibold leading-tight tracking-[-0.6px] text-[#222222]'>
          Pagina non trovata
        </h1>
        <p className='mt-3 text-[16px] leading-relaxed text-[#6a6a6a]'>
          Il link potrebbe essere sbagliato, oppure la pagina non esiste più.
        </p>
        <div className='mt-8'>
          <Button asChild>
            <Link href='/'>Torna alla home</Link>
          </Button>
        </div>
      </div>
    </div>
  );
};

export default NotFoundPage;
