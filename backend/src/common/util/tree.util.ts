// 자기 참조 트리(부서, 게시판, 댓글 등)를 트리 순서의 평평한 목록으로 변환한다.
// ex) 경영지원본부 / 경영지원본부/인사팀 / 경영지원본부/총무팀 / 사업본부 / 사업본부/영업팀 ...

interface TreeItem {
    id: number;
}

// 이름과 정렬 순서가 있는 트리 (부서, 게시판)
interface NamedTreeItem extends TreeItem {
    name: string;
    sortOrder: number;
}

export type TreeListItem<T> = T & {
    depth: number; // 최상위 0부터
    path: string;  // 최상위부터 자기까지의 이름 (구분자 /), 이름이 없는 트리(댓글)는 빈 문자열
};

// 형제 간 기본 순서: sortOrder → id (조회 쿼리의 orderBy와 관계없이 순서 고정)
const bySortOrder = ( a: NamedTreeItem, b: NamedTreeItem ) => a.sortOrder - b.sortOrder || a.id - b.id;

//* items: 전체 목록 (조회 순서 무관), getParentId: 상위 id를 꺼내는 함수
// compare: 형제 간 순서. 부서·게시판은 생략(sortOrder 순), 댓글처럼 sortOrder가 없으면 직접 넘긴다.
// ex) toTreeList( comments, ( c ) => c.parentCommentId, ( a, b ) => a.createdAt.getTime() - b.createdAt.getTime() || a.id - b.id )
export function toTreeList<T extends NamedTreeItem>(
    items: T[],
    getParentId: ( item: T ) => number | null,
): TreeListItem<T>[];
export function toTreeList<T extends TreeItem>(
    items: T[],
    getParentId: ( item: T ) => number | null,
    compare: ( a: T, b: T ) => number,
): TreeListItem<T>[];
export function toTreeList<T extends TreeItem>(
    items: T[],
    getParentId: ( item: T ) => number | null,
    compare: ( a: T, b: T ) => number = bySortOrder as unknown as ( a: T, b: T ) => number,
): TreeListItem<T>[] {
    // 상위 id → 하위 목록 (상위가 목록에 없으면 최상위로 취급해 빠지지 않게)
    const ids = new Set( items.map( ( item ) => item.id ) );
    const childrenMap = new Map<number | null, T[]>();

    for ( const item of items ) {
        const parentId = getParentId( item );
        const key = parentId !== null && ids.has( parentId ) ? parentId : null;

        const children = childrenMap.get( key ) ?? [];
        children.push( item );
        childrenMap.set( key, children );
    }

    for ( const children of childrenMap.values() ) {
        children.sort( compare );
    }

    // 전위 순회: 자기 자신을 먼저 넣고, 그 다음 하위 항목들을 순서대로 넣는다.
    const result: TreeListItem<T>[] = [];

    const visit = ( parentId: number | null, depth: number, parentPath: string ) => {
        for ( const item of childrenMap.get( parentId ) ?? [] ) {
            const name = ( item as Partial<NamedTreeItem> ).name;
            const path = name === undefined ? '' : parentPath ? `${parentPath}/${name}` : name;

            result.push({ ...item, depth, path });
            visit( item.id, depth + 1, path );
        }
    };

    visit( null, 0, '' );

    return result;
}

//* 자기부터 최상위까지의 id (부서의 "하위 부서 포함" 판단: 내 소속의 상위 중 하나가 대상이면 포함)
// parentOf: id → 상위 id (전체 트리를 한 번 읽어 만든다)
export function getSelfAndAncestorIds(
    id: number,
    parentOf: Map<number, number | null>,
): number[] {
    const ids: number[] = [];
    let current: number | null | undefined = id;

    // 순환은 수정할 때 막지만, 혹시 생겨도 무한 반복하지 않게 방문한 id에서 멈춘다
    while( current !== null && current !== undefined && !ids.includes( current ) ){
        ids.push( current );
        current = parentOf.get( current );
    }

    return ids;
}
