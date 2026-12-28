package de.closette.app.lab;

/** Exact IEEE round-to-nearest-even BF16 -> FP16 storage, rejecting overflow. */
final class FashnHalf {
    static int fromBf16(int bits) {
        int sign=bits&0x8000,exp=(bits>>>7)&255,f=bits&127;
        if(exp==255)throw new IllegalArgumentException("nonfinite model tensor");
        int e=exp-112;
        if(e>=31)throw new IllegalArgumentException("FP16 overflow");
        if(e>0)return sign|(e<<10)|(f<<3);
        if(exp==0||e< -10)return sign;
        int m=128+f;
        int n=e+2;
        if(n>=0)return sign|(m<<n);
        int shift=-n,base=m>>>shift,rest=m&((1<<shift)-1),half=1<<(shift-1);
        if(rest>half||(rest==half&&(base&1)!=0))base++;
        return sign|base;
    }
    private FashnHalf(){}
}
