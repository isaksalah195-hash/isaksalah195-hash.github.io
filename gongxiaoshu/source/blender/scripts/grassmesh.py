"""Simplify the visible lawn without changing the walkable height field."""
def adaptive(verts,cols,rows):
    # Merge near-planar cells. Match every shared boundary sample of a finer
    # neighbour to prevent cracks. Collision always uses the original grid.
    cells=[]
    corners=set()
    def cell(i,j,n):
        def height(a,b):return verts[(j+b)*cols+i+a][2]
        error=0
        if n>1:
            if i+n>=cols or j+n>=rows:
                error=1
            else:
                a,b,c,d=height(0,0),height(n,0),height(0,n),height(n,n)
                error=abs(a+d-b-c)*.5
                for y in range(n+1):
                    if error>.021:break
                    for x in range(n+1):
                        h=a+((b-a)*x+(c-a)*y)/n
                        error=max(error,abs(height(x,y)-h))
        if i>=cols-1 or j>=rows-1:return
        if error>.021:
            for u in (0,n//2):
                for v in (0,n//2):
                    cell(i+u,j+v,n//2)
        else:
            cells.append((i,j,n))
            corners.update(((i,j),(i+n,j),(i,j+n),(i+n,j+n)))
    for i in range(0,cols-1,32):
        for j in range(0,rows-1,32):cell(i,j,32)
    vs,faces,indices=[],[],{}
    def index(x,y):
        k=y*cols+x
        if k not in indices:
            indices[k]=len(vs)
            vs.append(verts[k])
        return indices[k]
    for i,j,n in cells:
        edge=[]
        if n>1:
            for x,y,u,v in ((i,j,1,0),(i+n,j,0,1),(i+n,j+n,-1,0),(i,j+n,0,-1)):
                for k in range(n):
                    a,b=x+u*k,y+v*k
                    if (a,b) in corners or a==0 or b==0 or a==cols-1 or b==rows-1:
                        edge.append(index(a,b))
        if len(edge)>4:
            m=index(i+n//2,j+n//2)
            faces.extend((m,a,b) for a,b in zip(edge,edge[1:]+edge[:1]))
        else:
            a,b,c,d=index(i,j),index(i+n,j),index(i,j+n),index(i+n,j+n)
            faces.extend(((a,b,c),(b,d,c)))
    print('LAWN SIMPLIFIED',len(faces),'from',2*(cols-1)*(rows-1))
    return vs,faces
